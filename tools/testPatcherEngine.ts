import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { generateSigningKey, signApkV1AndV2 } from '../src/patcher/apkSigner';
import {
  patchModule0,
  patchModule420,
  patchModule527,
  patchModule2135,
  patchModule2147,
  patchModule2159,
  patchModule2182,
  patchModule2184,
  patchModule2225,
  patchModule2226,
  patchModule2302,
  patchModule2466,
  patchModule2467,
  patchModule2469,
  patchModuleDynamicDimensions,
} from '../src/patcher/bundlePatcher';
import { patchAndroidManifest } from '../src/patcher/manifestPatcher';
import { patchApk } from '../src/patcher/patchApk';
import type { PatchPackManifest } from '../src/patcher/types';
import { buildAlignedZip, crc32, inflateEntry, parseZip } from '../src/patcher/zipCodec';
import {
  PatcherStore,
  cloneSigningKeyMaterial,
  resolvePatchPackUrls,
} from '../src/stores/PatcherStore';

const ROOT = path.resolve(import.meta.dirname, '..');
const ORIG_APK_PATH = path.join(ROOT, 'local-baseline', 'apex_hq_1.18.1_orig.apk');

const AAPT2 = 'C:/Users/Matt/AppData/Local/Android/Sdk/build-tools/37.0.0/aapt2.exe';
const ZIPALIGN = 'C:/Users/Matt/AppData/Local/Android/Sdk/build-tools/37.0.0/zipalign.exe';
const APKSIGNER = 'C:/Users/Matt/AppData/Local/Android/Sdk/build-tools/37.0.0/apksigner.bat';
const DEXDUMP = 'C:/Users/Matt/AppData/Local/Android/Sdk/build-tools/37.0.0/dexdump.exe';

test('zipCodec 4-byte aligns STORE entries like resources.arsc across odd name lengths', () => {
  const arscData = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const textData = new TextEncoder().encode('hello');
  const { zipBytes } = buildAlignedZip([
    { kind: 'data', name: 'a.txt', data: textData, method: 8 },
    { kind: 'data', name: 'resources.arsc', data: arscData, method: 0 },
  ]);

  const parsed = parseZip(zipBytes);
  const arsc = parsed.find((e) => e.name === 'resources.arsc');
  assert.ok(arsc);
  assert.equal(arsc.method, 0);
  assert.equal(arsc.dataOffset % 4, 0, `Expected resources.arsc dataOffset % 4 === 0, got ${arsc.dataOffset}`);
  assert.deepEqual(inflateEntry(arsc), arscData);
});

test('manifestPatcher rejects non-AXML input buffers cleanly', () => {
  assert.throws(() => patchAndroidManifest(new Uint8Array(8)), /invalid AXML header/);
});

test('resolvePatchPackUrls resolves GitHub Pages subpath with or without trailing slash, query, or hash', () => {
  const expectedPages = {
    manifestUrl: 'https://aellinsar.github.io/mea-apex-patcher/patch-pack/manifest.json',
    packUrl: 'https://aellinsar.github.io/mea-apex-patcher/patch-pack/arm64-pack.bin',
  };

  assert.deepEqual(resolvePatchPackUrls('https://aellinsar.github.io/mea-apex-patcher/'), expectedPages);
  assert.deepEqual(resolvePatchPackUrls('https://aellinsar.github.io/mea-apex-patcher'), expectedPages);
  assert.deepEqual(
    resolvePatchPackUrls('https://aellinsar.github.io/mea-apex-patcher?ref=readme#install'),
    expectedPages,
  );
  assert.deepEqual(
    resolvePatchPackUrls('https://aellinsar.github.io/mea-apex-patcher/?ref=readme#install'),
    expectedPages,
  );
  assert.deepEqual(
    resolvePatchPackUrls('https://aellinsar.github.io/mea-apex-patcher/index.html?ref=readme#install'),
    expectedPages,
  );
  assert.deepEqual(resolvePatchPackUrls('http://localhost:3005/?dev=1#top'), {
    manifestUrl: 'http://localhost:3005/patch-pack/manifest.json',
    packUrl: 'http://localhost:3005/patch-pack/arm64-pack.bin',
  });
});

test('PatcherStore keeps signingKey and selectedFile structuredClone-safe across MobX actions', async () => {
  const store = new PatcherStore();
  await store.rotateSigningKey();
  assert.ok(store.signingKey);

  const dummyBlob = new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], {
    type: 'application/vnd.android.package-archive',
  });
  store.selectedFile = dummyBlob as unknown as File;

  const req = store.createWorkerRequest(
    'https://apex.arwam.com/patch-pack/manifest.json',
    'https://apex.arwam.com/patch-pack/arm64-pack.bin',
  );
  const cloned = structuredClone(req);
  assert.equal(cloned.type, 'patch');
  assert.deepEqual(cloned.signingKey, cloneSigningKeyMaterial(store.signingKey));

  // Verify Save key / Load key (.json) cryptographic round-trip and tamper rejection
  const exportedJson = store.serializeSigningKeyJson();
  const store2 = new PatcherStore();
  const imported = await store2.importSigningKeyJsonText(exportedJson);
  assert.equal(imported.certSha256Hex, store.signingKey.certSha256Hex);
  assert.deepEqual(store2.signingKey, cloneSigningKeyMaterial(store.signingKey));

  const tampered = JSON.parse(exportedJson);
  tampered.certSha256Hex = '0'.repeat(64);
  await assert.rejects(
    () => store2.importSigningKeyJsonText(JSON.stringify(tampered)),
    /checksum does not match/,
  );
});

function runModuleInVm(patchedCode: string, deps: Record<number, unknown> = {}): Record<string, any> {
  let captured: Record<string, any> = {};
  const babelHelpers = {
    extends: Object.assign,
    interopRequireDefault(obj: any) {
      return obj && obj.__esModule ? obj : { default: obj };
    },
    classCallCheck() {},
    possibleConstructorReturn(self: any, call: any) {
      return call || self;
    },
    inherits(subClass: any, superClass: any) {
      if (superClass) {
        subClass.prototype = Object.create(superClass.prototype);
        subClass.prototype.constructor = subClass;
        Object.setPrototypeOf(subClass, superClass);
      }
    },
    createClass(Constructor: any, protoProps?: any[], staticProps?: any[]) {
      const define = (target: any, props: any[]) => {
        for (const p of props) {
          Object.defineProperty(target, p.key, { ...p, enumerable: false, configurable: true });
        }
      };
      if (protoProps) define(Constructor.prototype, protoProps);
      if (staticProps) define(Constructor, staticProps);
      return Constructor;
    },
  };
  const regeneratorRuntime = {
    awrap(promise: Promise<unknown>) {
      return { __awrap: true, promise };
    },
    async(innerFn: (ctx: any) => any, _outer: unknown, self: unknown, tryLocsList?: number[][]) {
      const ctx: any = {
        prev: 0,
        next: 0,
        sent: undefined,
        done: false,
        catch(tryLoc: number) {
          for (const entry of tryLocsList || []) {
            if (entry[0] === tryLoc) return ctx.t0;
          }
          return undefined;
        },
        stop() {
          this.done = true;
        },
        abrupt(_type: string, val: unknown) {
          this.done = true;
          return val;
        },
      };
      return (async () => {
        while (!ctx.done) {
          const out = innerFn.call(self, ctx);
          if (out && typeof out === 'object' && out.__awrap) {
            ctx.sent = await out.promise;
          }
        }
      })();
    },
  };
  const sandbox = {
    GLOBAL: {},
    babelHelpers,
    regeneratorRuntime,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    JSON,
    Object,
    String,
    isNaN,
    __d(factory: any) {
      const exportsObj: Record<string, any> = {};
      const moduleObj = { exports: exportsObj };
      factory(sandbox, (id: number) => deps[id] ?? {}, moduleObj, exportsObj);
      captured = moduleObj.exports;
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(patchedCode, sandbox);
  return captured;
}

test('bundlePatcher patches Module 2147 for 2-stage EA Help SSO even with auto:true', () => {
  const origSnippet =
    '__d(function(e,t,a,n){' +
    'var m={default:{locale:function(){return "en_US"}}},' +
    'p={NUCLEUS_ACCOUNTS_URL:"https://accounts.ea.com",NUCLEUS_CLIENT:"ME4-MOBILE-COMPANION",NUCLEUS_REDIRECT_ANDROID:"https://localhost"},' +
    'g={convertToNucleusLocale:function(x){return x}},' +
    'l={Linking:{canOpenURL:function(){return Promise.resolve(!0)},openURL:function(){return Promise.resolve()}}},' +
    'v={default:{push:function(){},pop:function(){},jumpReset:function(){},jump:function(){}}},' +
    'L={TARGETS:{PARENT:"P",HOME:"H"}},F={default:"E"},te="STATE_XYZ",' +
    'ee=function(loc){return p.NUCLEUS_ACCOUNTS_URL+"/connect/auth?response_type=code&redirect_uri="+encodeURI(p.NUCLEUS_REDIRECT_ANDROID)+"&locale="+loc+"&client_id="+p.NUCLEUS_CLIENT};' +
    'function Login(e){var n={props:e,getStateFromStores:function(){return{}},setState:function(u){n.state=Object.assign({},n.state,u)},clearStateandResetTimer:function(){},unauthenticate:function(){}};' +
    'n.onLoginError=function(){n.clearStateandResetTimer(!0),n.props.auto||v.default.push(L.TARGETS.PARENT,F.default,{target:L.TARGETS.PARENT,message:"LoginFlow_nucleus_error",onClose:function(){v.default.pop(L.TARGETS.PARENT),v.default.jumpReset(),v.default.jump(L.TARGETS.HOME)}}),n.props.onLoginError&&n.props.onLoginError()};' +
    'n.onNavigationStateChange=function(e){if(new RegExp("^"+p.NUCLEUS_REDIRECT_ANDROID).exec(e.url)){var t=new RegExp("code=([^&?]*)"),a=t.exec(e.url);if(a){var r=a.slice(1)[0];if(new RegExp("state=([^&?]*)").exec(e.url).slice(1)[0]!==te)return void n.onLoginError();n.setState({code:r,login:!0})}else n.unauthenticate()}else e.url.indexOf("login")>-1||e.url.indexOf("about:blank")>-1||e.url.indexOf("funcaptcha")>-1||e.url.indexOf("ea.com")>-1||e.url.indexOf("google")>-1?n.setState({login:!0}):e.url.indexOf("http")>-1?(n.setState({login:!1,externalPage:!0}),l.Linking.canOpenURL(e.url).then(function(t){return t?l.Linking.openURL(e.url):null})):n.setState({login:!1});n.props.onNavStateChange&&n.props.onNavStateChange(e)};' +
    'return n.state=babelHelpers.extends(n.getStateFromStores(),{url:ee(m.default.locale())+"&state="+te,code:"NA",progress:0,showView:!0,loading:!0,login:!1,externalPage:!1,unauth:e.unauth}),n}' +
    'n.default=Login;},2147);';

  const patched = patchModule2147(origSnippet);
  const captured = runModuleInVm(patched);

  const comp = captured.default({});
  assert.equal(comp.ssoBootstrapped, false);
  assert.match(comp.state.url, /^https:\/\/accounts\.ea\.com\/connect\/auth\?client_id=origin_CE/);
  comp.onNavigationStateChange({ url: 'https://help.ea.com/en/help-home/' });
  assert.equal(comp.ssoBootstrapped, true);
  assert.match(comp.state.url, /client_id=ME4-MOBILE-COMPANION/);
  assert.equal(comp.state.login, false);

  comp.onNavigationStateChange({ url: 'https://localhost/?code=CODE_OK&state=STATE_XYZ' });
  assert.equal(comp.state.code, 'CODE_OK');
  assert.equal(comp.state.login, true);

  const compAuto = captured.default({ auto: true });
  assert.equal(compAuto.ssoBootstrapped, false);
  assert.match(compAuto.state.url, /^https:\/\/accounts\.ea\.com\/connect\/auth\?client_id=origin_CE/);

  // ERR_ABORTED during signin.ea.com -> 2FA redirect must NOT nuke the login WebView
  let errorTriggered = false;
  const compAbort = captured.default({
    onLoginError: () => {
      errorTriggered = true;
    },
  });
  compAbort.onLoginError({
    nativeEvent: { url: 'https://signin.ea.com/p/juno/login', code: -1, description: 'net::ERR_ABORTED' },
  });
  assert.equal(errorTriggered, false);
});

test('bundlePatcher patches Module 2226 to subtract Orbit clock skew', () => {
  const snippet =
    '__d(function(e,n,a,t){Object.defineProperty(t,"__esModule",{value:!0});' +
    'var u=n(365),s=babelHelpers.interopRequireDefault(u),l=function(){function e(){}return babelHelpers.createClass(e,null,[' +
    '{key:"endingIn",value:function(e){var n=arguments.length>1&&void 0!==arguments[1]?arguments[1]:0,a=(0,s.default)().add(n,"ms").unix(),t=(0,s.default)(e).add(5,"s").unix();return s.default.duration(t-a,"s")}},' +
    '{key:"endingInUnix",value:function(e){var n=arguments.length>1&&void 0!==arguments[1]?arguments[1]:0,a=(0,s.default)().add(n,"ms").unix(),t=(0,s.default)(e,"X").add(5,"s").unix();return s.default.duration(t-a,"s")}}' +
    ']),e}();t.default=l},2226);';

  const momentMock: any = (val?: number) => {
    let ms = typeof val === 'number' ? val * 1000 : 100_000;
    return {
      add(v: number, unit: string) {
        ms += unit === 's' ? v * 1000 : v;
        return this;
      },
      subtract(v: number, unit: string) {
        ms -= unit === 's' ? v * 1000 : v;
        return this;
      },
      unix() {
        return Math.floor(ms / 1000);
      },
    };
  };
  momentMock.duration = (secs: number) => ({ asSeconds: () => secs });

  const captured = runModuleInVm(patchModule2226(snippet), { 365: momentMock });
  // Local clock 30s ahead of server (offset = +30000ms): serverNow = 70s, target+5s = 105s => +35s left
  assert.equal(captured.default.endingIn(100, 30_000).asSeconds(), 35);
  assert.equal(captured.default.endingInUnix(100, 30_000).asSeconds(), 35);
});

test('bundlePatcher patches Module 420 to stub retired Google Analytics native bridge', async () => {
  const snippet =
    '__d(function(e,g,o,a){Object.defineProperty(a,"__esModule",{value:!0}),a.GoogleAnalyticsBridge=a.GoogleTagManagerBridge=void 0;var i=g(39),l=i.NativeModules.GoogleTagManagerBridge,d=i.NativeModules.GoogleAnalyticsBridge;a.GoogleTagManagerBridge=l,a.GoogleAnalyticsBridge=d},420);';

  let nativeAccessed = false;
  const captured = runModuleInVm(patchModule420(snippet), {
    39: {
      get NativeModules() {
        nativeAccessed = true;
        throw new Error('Should not touch NativeModules.GoogleAnalyticsBridge');
      },
    },
  });

  assert.equal(nativeAccessed, false);
  assert.equal(captured.GoogleAnalyticsBridge.nativeTrackerId, null);
  captured.GoogleAnalyticsBridge.setAppName('UA-34713340-5', 'APEX HQ');
  captured.GoogleAnalyticsBridge.trackEventWithCustomDimensionValues('UA-34713340-5', 'API', 'TEST', {}, {});
  captured.GoogleAnalyticsBridge.trackException('UA-34713340-5', 'err', false);
  assert.equal(await captured.GoogleTagManagerBridge.openContainerWithId('GTM-1'), false);
});

test('bundlePatcher patches Module 2302 to propagate 401 and extract error reason', async () => {
  const snippet =
    '__d(function(e,t,a,n){Object.defineProperty(n,"__esModule",{value:!0});' +
    'var r=t(424),s=babelHelpers.interopRequireDefault(r),c=t(430),u=function(){function e(){}return babelHelpers.createClass(e,[{key:"consumeInventoryItem",value:function(e,t){var a,n;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return a=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,c.PostInventoryConsume)().setOrbitSID(e).setItems([{itemId:t}]).fetch());case 4:a=r.sent,r.next=11;break;case 7:return r.prev=7,r.t0=r.catch(1),s.default.dispatch({actionType:"API_ERROR",data:{message:r.t0.gameActive?"Error_game_concurrent":"Error_request_failed"}}),r.abrupt("return");case 11:if(!a.ok){r.next=18;break}return r.next=14,regeneratorRuntime.awrap(a.json());case 14:n=r.sent,s.default.dispatch({actionType:"ADD_TO_INVENTORY",data:{remove:[{itemId:t}],items:n.itemsEarned}}),r.next=19;break;case 18:s.default.dispatch({actionType:"API_ERROR",data:{message:null}});case 19:case"end":return r.stop()}},null,this,[[1,7]])}}]),e}();n.default=new u},2302);';

  const dispatches: Array<{ actionType: string; data: any }> = [];
  let mockResponse: any;
  const captured = runModuleInVm(patchModule2302(snippet), {
    424: { dispatch: (ev: any) => dispatches.push(ev) },
    430: {
      PostInventoryConsume: () => ({
        setOrbitSID() {
          return this;
        },
        setItems() {
          return this;
        },
        fetch: async () => mockResponse,
      }),
    },
  });

  mockResponse = { ok: false, status: 401, json: async () => ({ reason: 'Session not found.' }) };
  await captured.default.consumeInventoryItem('sid-1', 'item-1');
  assert.equal(dispatches.at(-1)?.actionType, 'API_ERROR');
  assert.equal(dispatches.at(-1)?.data.response.status, 401);

  mockResponse = { ok: false, status: 409, json: async () => ({ reason: 'Inventory full' }) };
  await captured.default.consumeInventoryItem('sid-1', 'item-1');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(dispatches.at(-1)?.actionType, 'API_ERROR');
  assert.equal(dispatches.at(-1)?.data.response.status, 409);
  assert.equal(dispatches.at(-1)?.data.message, 'Inventory full');
  assert.equal(dispatches.at(-1)?.data.plainText, true);
});

test('bundlePatcher patches Module 2182 to coalesce loads, fence stale GET /striketeams, dedupe /resolve, and surface 401/409/500 errors', async () => {
  const snippet =
    '__d(function(e,t,a,r){Object.defineProperty(r,"__esModule",{value:!0});' +
    'var n=t(424),s=babelHelpers.interopRequireDefault(n),i=t(430),u=function(){function e(){var t=this;babelHelpers.classCallCheck(this,e),this.purchaseStrikeTeamWithMissionCurrency=function(e){return t.purchaseStrikeTeam(e,"MissionCurrency")}}return babelHelpers.createClass(e,[' +
    '{key:"setStrikeTeamNameById",value:function(e,t,a){var r;return regeneratorRuntime.async(function(n){for(;;)switch(n.prev=n.next){case 0:return r=void 0,n.prev=1,n.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsName)().fetch());case 4:case"end":return n.stop()}},null,this)}},' +
    '{key:"purchaseStrikeTeam",value:function(e,t){var a,r,n;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return a=void 0,u.prev=1,u.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsPurchase)().fetch());case 4:case"end":return u.stop()}},null,this)}},' +
    '{key:"loadStrikeTeams",value:function(e){var t,a;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return t=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,i.GetStrikeTeams)().setOrbitSID(e).fetch());case 4:t=r.sent,r.next=11;break;case 7:return r.prev=7,r.t0=r.catch(1),s.default.dispatch({actionType:"CONNECTION_ERROR"}),r.abrupt("return");case 11:if(!t.ok){r.next=19;break}return r.next=14,regeneratorRuntime.awrap(t.json());case 14:a=r.sent,s.default.dispatch({actionType:"LOAD_STRIKE_TEAMS",data:a.teams.list}),s.default.dispatch({actionType:"LOAD_STRIKE_TEAMS_REWARDS",data:{limit:a.inventoryItemLimit,count:a.inventoryItemCount}}),s.default.dispatch({actionType:"LOAD_MAX_TEAM_CAP",data:a.teams.cap}),s.default.dispatch({actionType:"LOAD_NEXT_TEAM_PURCHASE_COST",data:a.nextPurchaseCosts});case 19:case"end":return r.stop()}},null,this,[[1,7]])}},' +
    '{key:"equiptStrikeTeam",value:function(e,t,a){var r,n,u;return regeneratorRuntime.async(function(o){for(;;)switch(o.prev=o.next){case 0:return r=void 0,o.prev=1,o.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsToEquipmentName)().fetch());case 4:case"end":return o.stop()}},null,this)}},' +
    '{key:"retireStrikeTeam",value:function(e,t){var a;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return a=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsRetire)().fetch());case 4:case"end":return r.stop()}},null,this)}},' +
    '{key:"sendSquadOnMission",value:function(e,t,a,r){var n,c;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return n=void 0,u.prev=1,u.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsToMissionName)().setOrbitSID(r).setLiveMissionName(t).setTeamId(e.id).fetch());case 4:n=u.sent,n.ok&&(c=n.body,s.default.dispatch({actionType:"SENT_SQUAD_ON_MISSION",data:{squadId:e.id,mission:c}}));case 5:case"end":return u.stop()}},null,this)}},' +
    '{key:"loadSuccessRate",value:function(){}},' +
    '{key:"finishSquadsMission",value:function(e,t,a){var r,n,c;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return r=void 0,u.prev=1,n=(0,i.PostStrikeTeamsResolve)().setOrbitSID(a).setTeamId(e),u.next=5,regeneratorRuntime.awrap(n.fetch());case 5:r=u.sent,u.next=12;break;case 8:return u.prev=8,u.t0=u.catch(1),s.default.dispatch({actionType:"API_ERROR",data:{message:u.t0.gameActive?"Error_game_concurrent":"Error_request_failed"}}),u.abrupt("return");case 12:if(!r.ok){u.next=20;break}return u.next=15,regeneratorRuntime.awrap(r.json());case 15:c=u.sent,s.default.dispatch({actionType:"FINISHED_SQUADS_MISSION",data:{squadId:e,missionId:t,summary:c}}),c.traitsAcquired&&c.traitsAcquired.length&&this.loadSuccessRate(a),u.next=21;break;case 20:409===r.status?s.default.dispatch({actionType:"MISSION_COLLECT_ERROR",data:{squadId:e,missionId:t}}):s.default.dispatch({actionType:"API_ERROR",data:{response:r,message:null}});case 21:case"end":return u.stop()}},null,this,[[1,8]])}},' +
    '{key:"viewedMissionResult",value:function(e){s.default.dispatch({actionType:"VIEWED_MISSION_RESULT",data:{missionId:e}})}},' +
    '{key:"clearStrikeTeamStore",value:function(){return regeneratorRuntime.async(function(e){for(;;)switch(e.prev=e.next){case 0:s.default.dispatch({actionType:"CLEAR_STRIKE_TEAM_STORE"});case 1:case"end":return e.stop()}},null,this)}}' +
    ']),e}();r.default=new u},2182);';

  const dispatches: Array<{ actionType: string; data?: any }> = [];
  let getTeamsCalls = 0;
  let postResolveCalls = 0;
  let teamsFetcher: () => Promise<any> = async () => ({ ok: false, status: 401 });
  let resolveFetcher: () => Promise<any> = async () => ({ ok: false, status: 409 });
  const captured = runModuleInVm(patchModule2182(snippet), {
    424: { dispatch: (ev: any) => dispatches.push(ev) },
    430: {
      GetStrikeTeams: () => ({
        setOrbitSID() {
          return this;
        },
        fetch: () => {
          getTeamsCalls++;
          return teamsFetcher();
        },
      }),
      PostStrikeTeamsResolve: () => ({
        setOrbitSID() {
          return this;
        },
        setTeamId() {
          return this;
        },
        fetch: () => {
          postResolveCalls++;
          return resolveFetcher();
        },
      }),
      PostStrikeTeamsToMissionName: () => ({
        setOrbitSID() {
          return this;
        },
        setLiveMissionName() {
          return this;
        },
        setTeamId() {
          return this;
        },
        fetch: async () => ({ ok: true, body: { name: 'm1' } }),
      }),
    },
  });

  await captured.default.loadStrikeTeams('sid-1');
  assert.equal(dispatches.at(-1)?.actionType, 'API_ERROR');
  assert.equal(dispatches.at(-1)?.data.response.status, 401);

  resolveFetcher = async () => ({ ok: false, status: 409, json: async () => ({ reason: 'Already resolved' }) });
  await captured.default.finishSquadsMission('sq1', 'm1', 'sid-1');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(dispatches.at(-1)?.actionType, 'MISSION_COLLECT_ERROR');
  assert.equal(dispatches.at(-1)?.data.message, 'Already resolved');
  assert.equal(dispatches.at(-1)?.data.plainText, true);

  resolveFetcher = async () => ({ ok: false, status: 500, json: async () => ({ reason: 'Backend timeout' }) });
  await captured.default.finishSquadsMission('sq1', 'm1', 'sid-1');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(dispatches.at(-1)?.actionType, 'API_ERROR');
  assert.equal(dispatches.at(-1)?.data.response.status, 500);
  assert.equal(dispatches.at(-1)?.data.message, 'Backend timeout');
  assert.equal(dispatches.at(-1)?.data.plainText, true);

  resolveFetcher = async () => ({ ok: false, status: 401, json: async () => ({ reason: 'Session not found.' }) });
  await captured.default.finishSquadsMission('sq1', 'm1', 'sid-1');
  assert.equal(dispatches.at(-1)?.actionType, 'API_ERROR');
  assert.equal(dispatches.at(-1)?.data.response.status, 401);

  // Race test 1: 3 concurrent loadStrikeTeams calls coalesce into 1 HTTP GET
  dispatches.length = 0;
  getTeamsCalls = 0;
  let releaseStaleGet!: (val: any) => void;
  teamsFetcher = () =>
    new Promise((res) => {
      releaseStaleGet = res;
    });
  const p1 = captured.default.loadStrikeTeams('sid-race');
  const p2 = captured.default.loadStrikeTeams('sid-race');
  const p3 = captured.default.loadStrikeTeams('sid-race');
  assert.equal(getTeamsCalls, 1);

  // Race test 2: While that pre-resolve GET /striketeams is still in flight, two concurrent
  // finishSquadsMission('sq1', 'm1') calls fire; only 1 POST /resolve hits the network!
  postResolveCalls = 0;
  resolveFetcher = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ team: { id: 'sq1', name: 'Alpha' }, missionSuccessful: true, traitsAcquired: [] }),
  });
  await Promise.all([
    captured.default.finishSquadsMission('sq1', 'm1', 'sid-race'),
    captured.default.finishSquadsMission('sq1', 'm1', 'sid-race'),
  ]);
  // Even a back-to-back call right after 200 OK is suppressed for (sq1, m1)
  await captured.default.finishSquadsMission('sq1', 'm1', 'sid-race');
  assert.equal(postResolveCalls, 1);
  assert.equal(dispatches.filter((d) => d.actionType === 'FINISHED_SQUADS_MISSION').length, 1);

  // Now the slow pre-resolve GET #1 resolves with stale mission still attached, while fresh GET #2
  // simulates a lagging read replica still returning m1 on sq1:
  teamsFetcher = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      teams: { list: [{ id: 'sq1', name: 'Alpha', mission: { name: 'm1' } }], cap: 6 },
      inventoryItemLimit: 200,
      inventoryItemCount: 5,
      nextPurchaseCosts: { MissionCurrency: 40 },
    }),
  });
  releaseStaleGet({
    ok: true,
    status: 200,
    json: async () => ({
      teams: { list: [{ id: 'sq1', name: 'Alpha', mission: { name: 'm1' } }], cap: 6 },
      inventoryItemLimit: 200,
      inventoryItemCount: 5,
      nextPurchaseCosts: { MissionCurrency: 40 },
    }),
  });
  await Promise.all([p1, p2, p3]);
  await new Promise((resolve) => setTimeout(resolve, 15));

  // Stale GET #1 was dropped (triggered fresh GET #2), and GET #2 stripped the just-resolved mission!
  assert.equal(getTeamsCalls, 2);
  const loadEvents = dispatches.filter((d) => d.actionType === 'LOAD_STRIKE_TEAMS');
  assert.equal(loadEvents.length, 1);
  assert.equal(loadEvents[0].data[0].mission, undefined);

  // Sending sq1 on m1 again clears the resolved marker so re-running a failed mission works
  await captured.default.sendSquadOnMission({ id: 'sq1', name: 'Alpha' }, 'm1', 'Outlaw', 'sid-race');
  await captured.default.loadStrikeTeams('sid-race');
  const latestLoad = dispatches.filter((d) => d.actionType === 'LOAD_STRIKE_TEAMS').at(-1)!;
  assert.equal(latestLoad.data[0].mission.name, 'm1');
});

test('bundlePatcher patches Module 527, 2225, 2467, and 2469 for per-squad modal keys, result isolation, and Android Back cleanup', async () => {
  // Module 527: per-squad+mission route key on MissionCompleteModal
  const mod527Snippet =
    '__d(function(e,a,t,n){Object.defineProperty(n,"__esModule",{value:!0}),n.ACTIONS=void 0;' +
    'var i=a(366),l=babelHelpers.interopRequireDefault(i),u=a(424),p=babelHelpers.interopRequireDefault(u),' +
    'r=n.ACTIONS={PUSH:"nav_push"},c=function(){function e(){}return babelHelpers.createClass(e,[' +
    '{key:"push",value:function(e,a){var t=arguments.length>2&&void 0!==arguments[2]?arguments[2]:{},n={key:(0,l.default)(a.screenName),view:a,props:t};p.default.dispatch({actionType:r.PUSH,target:e,route:n})}}' +
    ']),e}();n.default=new c},527);';
  const navDispatches: any[] = [];
  const mod527 = runModuleInVm(patchModule527(mod527Snippet), {
    366: (s: string) => `hash(${s})`,
    424: { dispatch: (ev: any) => navDispatches.push(ev) },
  });
  const modalView = { screenName: 'MissionCompleteModal' };
  mod527.default.push('PARENT', modalView, { mission: { name: 'm1', team: { id: 't1' } } });
  mod527.default.push('PARENT', modalView, { mission: { name: 'm1', team: { id: 't1' } } });
  mod527.default.push('PARENT', modalView, { mission: { name: 'm2', team: { id: 't2' } } });
  assert.equal(navDispatches[0].route.key, navDispatches[1].route.key);
  assert.notEqual(navDispatches[0].route.key, navDispatches[2].route.key);

  // Module 2225: squad-scoped getMissionResults and VIEWED_MISSION_RESULT
  let storeDispatchCb!: (ev: any) => void;
  const mod2225Snippet =
    '__d(function(e,t,n,a){function u(e){var t=y.findIndex(function(t){return t.id===e.team.id}),n=y.find(function(t){return t.id===e.team.id});e.team.liveMission=n.liveMission,y[t]=e.team}' +
    'function m(e,t){var n=I.default.clone(t);n.id=e,x.push(n)}' +
    'function E(e){var t=x.find(function(t){return t.id===e});if(t){delete y.find(function(e){return e.id===t.team.id}).mission,x.splice(x.indexOf(t),1)}}' +
    'Object.defineProperty(a,"__esModule",{value:!0});' +
    'var I={default:{clone:(o:any)=>({...o}),cloneDeep:(o:any)=>o?JSON.parse(JSON.stringify(o)):o}},' +
    'R={default:t(424)},y=[{id:"t1",mission:{name:"m1"}},{id:"t2",mission:{name:"m1"}}],x=[],' +
    'H=function(){function t(){}return babelHelpers.createClass(t,[' +
    '{key:"emitChange",value:function(){}},' +
    '{key:"getMissionResults",value:function(e){return I.default.cloneDeep(x.find(function(t){return t.id===e}))}}' +
    ']),t}(),P=new H;' +
    'R.default.register(function(e){switch(e.actionType){' +
    'case"VIEWED_MISSION_RESULT":E(e.data.missionId),P.emitChange();break;' +
    'case"FINISHED_SQUADS_MISSION":m(e.data.missionId,e.data.summary),u(e.data.summary),P.emitChange();break' +
    '}}),a.default=P},2225);';
  const mod2225 = runModuleInVm(
    patchModule2225(mod2225Snippet.replace(/\(o:any\)=>/g, 'function(o){return ').replace(/\(\{\.\.\.o\}\)/, 'Object.assign({},o)}').replace(/o\?JSON\.parse\(JSON\.stringify\(o\)\):o/, 'o?JSON.parse(JSON.stringify(o)):o}')),
    {
      424: {
        register: (cb: any) => {
          storeDispatchCb = cb;
        },
      },
    },
  );
  storeDispatchCb({
    actionType: 'FINISHED_SQUADS_MISSION',
    data: { missionId: 'm1', summary: { team: { id: 't1' }, missionSuccessful: false } },
  });
  assert.equal(mod2225.default.getMissionResults('m1', 't2'), undefined);
  assert.equal(mod2225.default.getMissionResults('m1', 't1').team.id, 't1');
  storeDispatchCb({ actionType: 'VIEWED_MISSION_RESULT', data: { missionId: 'm1', squadId: 't1' } });
  assert.equal(mod2225.default.getMissionResults('m1', 't1'), undefined);

  // Module 2467: isolate two teams active on the same mission and key cards by mission:teamId
  const mod2467Snippet =
    '__d(function(e,t,i,s){var a={default:{createElement:function(_c,props){return props}}},U={default:"Item"},v={default:{push(){}}},p={TARGETS:{}},x={},k={},D={};' +
    's.run=function(e,t){e.forEach(function(e){var i=t.find(function(t){return t.name===e.mission.name});i?(i.isActive=!0,i.team=e):(e.mission.liveMission.isActive=!0,e.mission.liveMission.team=e,t.push(e.mission.liveMission))});' +
    'var s=t;return s.map(function(e,t){return a.default.createElement(U.default,{mission:e,index:t,key:e.name,onPress:function(){v.default.push(p.TARGETS.STRIKETEAMS,x.default,{missionId:e.name})},onPressSend:function(){v.default.push(p.TARGETS.PARENT,k.default,{missionId:e.name})},onPressComplete:function(){v.default.push(p.TARGETS.PARENT,D.default,{mission:e,shouldResolve:!0})}})})}},2467);';
  const mod2467 = runModuleInVm(patchModule2467(mod2467Snippet));
  const renderedCards = mod2467.run(
    [
      { id: 't1', mission: { name: 'm1', liveMission: { name: 'm1' } } },
      { id: 't2', mission: { name: 'm1', liveMission: { name: 'm1' } } },
    ],
    [{ name: 'm1' }],
  );
  assert.equal(renderedCards.length, 2);
  assert.deepEqual(
    renderedCards.map((c: any) => c.key),
    ['m1:t1', 'm1:t2'],
  );

  // Module 2469: state.result typo fix, squad-scoped result lookup, double-resolve guard, Android Back finalize
  const snippet =
    '__d(function(e,t,a,i){Object.defineProperty(i,"__esModule",{value:!0});' +
    'var s=t(413),S={hideNoAnimation:"hide",fadeInOut:"fade"},r={Animated:{Value:function(){}}},m=babelHelpers.interopRequireDefault(t(522)),_=babelHelpers.interopRequireDefault(t(428)),C=babelHelpers.interopRequireDefault(t(525)),A=babelHelpers.interopRequireDefault(t(2225)),G=babelHelpers.interopRequireDefault(t(2182));' +
    'var W=function(){var e=this;this.componentDidMount=function(){C.default.addChangeListener(e.onMissionResolveError),A.default.addChangeListener(e.onMissionResolved,"finished_st_mission"),e.props.shouldResolve&&!e.state.results&&e.resolveMission()},this.componentWillUnmount=function(){C.default.removeChangeListener(e.onMissionResolveError),A.default.removeChangeListener(e.onMissionResolved,"finished_st_mission")},this.resolveMission=function(){e.setState({resolving:!0},function(){var t=e.props.mission,a=m.default.getOrbitToken().sessionId;_.default.checkGameConcurrency(a,(0,s.convertToOrbitPlatform)(m.default.getActivePersonaPlatform())),G.default.finishSquadsMission(t.team.id,t.name,a)})},this.onMissionResolveError=function(){e.animation=S.hideNoAnimation},this.onMissionResolved=function(){var t=e.props.mission,a=A.default.getMissionResults(t.name);a&&e.setState({result:a,resolved:!0,resolving:!1})},this.onResolveFail=function(){e.setState({resolving:!1})},this.acceptResults=function(){var t=e.state.result;if(t){var a=m.default.getOrbitToken().sessionId;_.default.checkGameConcurrency(a,(0,s.convertToOrbitPlatform)(m.default.getActivePersonaPlatform())),G.default.viewedMissionResult(t.id),e.addCurrencies(),e.addRewards()}e.closeModal()}};' +
    'i.default=function(e,overrideState){var a={props:e,addCurrencies(){},addRewards(){},closeModal(){},setState:function(u,cb){Object.assign(a.state,u);cb&&cb()}};W.call(a);var i=e.result||A.default.getMissionResults(e.mission.name),l=!!i,n=!l&&e.shouldResolve;a.animation=S.fadeInOut,a.state=overrideState||{result:i,resolved:l,resolving:n,resultAnimation:new r.Animated.Value(1)};return a}},2469);';

  const events: string[] = [];
  const viewedCalls: Array<{ id: string; squadId?: string }> = [];
  let storeResult: any = null;
  const captured = runModuleInVm(patchModule2469(snippet), {
    413: { convertToOrbitPlatform: (p: string) => p },
    522: { getOrbitToken: () => ({ sessionId: 'sid-1' }), getActivePersonaPlatform: () => 'origin' },
    428: {
      checkGameConcurrency: async () => {
        events.push('checkGameConcurrency:start');
        await new Promise((resolve) => setTimeout(resolve, 10));
        events.push('checkGameConcurrency:done');
      },
    },
    525: { addChangeListener() {}, removeChangeListener() {} },
    2225: {
      addChangeListener() {},
      removeChangeListener() {},
      getMissionResults: (_m: string, sq?: string) =>
        storeResult && (!sq || storeResult.team?.id === sq) ? storeResult : undefined,
    },
    2182: {
      finishSquadsMission: () => {
        events.push('finishSquadsMission');
      },
      viewedMissionResult: (id: string, squadId?: string) => {
        viewedCalls.push({ id, squadId });
      },
    },
  });

  const modal = captured.default({ shouldResolve: true, mission: { team: { id: 't1' }, name: 'm1' } });
  modal.componentDidMount();
  modal.resolveMission();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(events, ['checkGameConcurrency:start', 'checkGameConcurrency:done', 'finishSquadsMission']);

  storeResult = { id: 'm1', team: { id: 't1' } };
  modal.onMissionResolved();
  modal.componentWillUnmount();
  assert.deepEqual(viewedCalls, [{ id: 'm1', squadId: 't1' }]);

  const alreadyResolved = captured.default(
    { shouldResolve: true, mission: { team: { id: 't1' }, name: 'm1' } },
    { result: { id: 'existing' }, resolved: true },
  );
  alreadyResolved.componentDidMount();
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(events.filter((e) => e === 'finishSquadsMission').length, 1);
  assert.equal(events.length, 5);
});

test('bundlePatcher patches Module 2466 to refresh strike teams on AppState resume only when active tab is STRIKETEAMS', () => {
  const snippet =
    '__d(function(e,t,a,l){Object.defineProperty(l,"__esModule",{value:!0});' +
    'var n=t(12),r=t(39),f=babelHelpers.interopRequireDefault(t(522)),_=babelHelpers.interopRequireDefault(t(2327)),v=babelHelpers.interopRequireDefault(t(2225)),k=babelHelpers.interopRequireDefault(t(2336)),O=babelHelpers.interopRequireDefault(t(2340)),C=t(2137),T=babelHelpers.interopRequireDefault(C);' +
    'var V=function(e){function t(e){babelHelpers.classCallCheck(this,t);var a=babelHelpers.possibleConstructorReturn(this,(t.__proto__||Object.getPrototypeOf(t)).call(this,e));' +
    'a.initializeData=function(){initCalls++};a.initialize=function(){};a.onTabSelect=function(){};' +
    'return a.onChange=a.initialize,a.state={openModal:!1,loading:!0,inBackground:!1},a}' +
    'return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentDidMount",value:function(){_.default.addChangeListener(this.onChange),v.default.addChangeListener(this.onChange),k.default.addChangeListener(this.onChange),O.default.addChangeListener(this.onChange),T.default.addChangeListener(this.onTabSelect,"JUMPTO_TAB"),this.initializeData(),this.initialize()}},{key:"componentWillUnmount",value:function(){_.default.removeChangeListener(this.onChange),v.default.removeChangeListener(this.onChange),k.default.removeChangeListener(this.onChange),O.default.removeChangeListener(this.onChange),T.default.removeChangeListener(this.onTabSelect,"JUMPTO_TAB")}}]),t}(n.Component);' +
    'l.default=V},2466);';

  const listeners: Array<(state: string) => void> = [];
  let removed = false;
  let initCalls = 0;
  let activeRoute = 'HOME';
  const wrappedSnippet = snippet.replace('initCalls++', 'f.default.__count()');

  const listenerHolder = { addChangeListener() {}, removeChangeListener() {} };
  const navStoreMock = {
    TARGETS: { STRIKETEAMS: 'STRIKETEAMS', HOME: 'HOME' },
    default: {
      ...listenerHolder,
      getActiveRouteKey: () => activeRoute,
    },
    __esModule: true,
  };
  const captured = runModuleInVm(patchModule2466(wrappedSnippet), {
    12: { Component: function Component() {} },
    39: {
      AppState: {
        addEventListener(_ev: string, fn: (s: string) => void) {
          listeners.push(fn);
        },
        removeEventListener(_ev: string, fn: (s: string) => void) {
          if (fn === listeners[0]) removed = true;
        },
      },
    },
    522: {
      getOrbitToken: () => ({ sessionId: 'sid-1' }),
      __count: () => {
        initCalls++;
      },
    },
    2327: listenerHolder,
    2225: listenerHolder,
    2336: listenerHolder,
    2340: listenerHolder,
    2137: navStoreMock,
  });

  const screen = new captured.default({});
  screen.componentDidMount();
  assert.equal(initCalls, 1);
  assert.equal(listeners.length, 1);
  // Closing notification permission prompt while on HOME must NOT trigger background refresh
  listeners[0]('active');
  assert.equal(initCalls, 1);
  // Resuming while actually viewing STRIKETEAMS refreshes data
  activeRoute = 'STRIKETEAMS';
  listeners[0]('active');
  assert.equal(initCalls, 2);
  screen.componentWillUnmount();
  assert.equal(removed, true);
});

test('bundlePatcher patches Module 0, 2135, 2159, and 2184 for local Strike Team notifications', async () => {
  const scheduled: any[] = [];
  const cancelled: any[] = [];
  let cancelAllCount = 0;
  let clearAllCount = 0;
  let requestPermCount = 0;
  const jumpedTo: string[] = [];
  let registeredDispatcherCb: ((ev: any) => void) | null = null;
  let configuredOnNotification: ((ev: any) => void) | null = null;
  const storage = new Map<string, string>([
    ['hasPromptedForNotifications', JSON.stringify({ seen: true })],
  ]);

  let orbitSessionId = '';
  let notifSettings: Record<string, boolean> = { striketeam: true, striketeam_mission_complete: true };
  let teamsList: any[] = [
    {
      id: 'squad-alpha',
      name: 'Alpha',
      mission: {
        name: 'm-gold-1',
        finishTime: '2026-11-30T19:00:00Z',
        liveMission: { descriptor: { locName: 'Outlaw Siege' } },
      },
    },
    { id: 'squad-bravo', name: 'Bravo' },
  ];

  const mod0Snippet =
    '__d(function(e,t,a,n){' +
    'var r={Component:function(){}},i={default:{createElement:function(v,p){return{v:v,p:p}}}},' +
    's=t(39),c={default:t(363)},h={default:t(371)},E={ANDROID_GCM:"473356066992",ENVIRONMENT:"prod"},' +
    'm={default:{trackException(){},trackEventWithCustomDimensionValues(){}}},' +
    'x={default:t(522)},G={default:t(424)},F={default:t(2135)},j={default:t(2136)},' +
    'K={default:{getStateFor:function(){return{index:0,routes:[{key:"index"}]}}}},' +
    'z={TARGETS:{PARENT:"PARENT",HOME:"HOME",CHARACTERS:"CHARACTERS",CAREER:"CAREER",UPDATES:"UPDATES",STRIKETEAMS:"STRIKETEAMS"}},' +
    'W={ACTIONS:{}},X={default:{initStack(){},jump:function(k){jumped(k)}}},' +
    'Y={default:{scene:{}}},Q={slideInRightOutLeft:function(){return{}}},' +
    'le={default:{screenName:"Splash"}},ie={default:{screenName:"Login"}},fe={default:{}},pe={default:{}},Se={default:{}},Te={default:{}},be={default:{}},Ce=800,Pe=1224;' +
    'function jumped(k){t(999).jump(k)}' +
    'c.default.configure({onRegister:function(e){var t=e.os,a=e.token,n=t+":"+a;F.default.setDeviceToken(n)},onNotification:function(){},senderID:E.ANDROID_GCM,permissions:{alert:!0,badge:!0,sound:!0},popInitialNotification:!0,requestPermissions:!1});' +
    'var Ie=function(e){function t(){var a=this,n={setState(u){Object.assign(n.state,u)},updateOrbitPresence(){},setDeviceTokenSettings(){}};' +
    'return n.onOrbitTokenSet=function(){n.setState({invalidState:!1}),n.updateOrbitPresence(),n.requestPushNotificationPermissions()},n.requestPushNotificationPermissions=function(){var e,t,r,i;return regeneratorRuntime.async(function(a){for(;;)switch(a.prev=a.next){case 0:if(j.default.hasDeviceToken()){a.next=19;break}return e=!1,t=!1,a.prev=3,a.next=6,regeneratorRuntime.awrap(s.AsyncStorage.getItem("hasPromptedForNotifications"));case 6:r=a.sent,i=JSON.parse(r),e=i&&i.seen,t=i&&i.accepted,a.next=14;break;case 12:a.prev=12,a.t0=a.catch(3);case 14:e&&t&&c.default.requestPermissions(),F.default.setNotificationPromptedStatus(e),F.default.setNotificationAcceptedStatus(t),a.next=20;break;case 19:n.setDeviceTokenSettings();case 20:case"end":return a.stop()}},null,a,[[3,12]])},' +
    'n.clearPushNotifications=function(){return regeneratorRuntime.async(function(e){for(;;)switch(e.prev=e.next){case 0:c.default.cancelAllLocalNotifications();case 1:case"end":return e.stop()}},null,a)},' +
    'n.renderScene=function(e){return e.scenes.map(function(t){var a=babelHelpers.extends({},e,{scene:t});return t.route.view.isAnimated?i.default.createElement(t.route.view,babelHelpers.extends({},a,t.route.props,{key:t.key})):i.default.createElement(s.Animated.View,{style:[Y.default.scene,(0,Q.slideInRightOutLeft)(a)],key:t.key},i.default.createElement(t.route.view,babelHelpers.extends({},a,t.route.props)))})},s.UIManager.setLayoutAnimationEnabledExperimental&&s.UIManager.setLayoutAnimationEnabledExperimental(!0),GLOBAL.originalXMLHttpRequest&&(GLOBAL.XMLHttpRequest=GLOBAL.originalXMLHttpRequest),X.default.initStack(z.TARGETS.PARENT,le.default,{checkAuth:!0}),n.state={appStateActive:!0,isConnected:!0,navState:K.default.getStateFor(z.TARGETS.PARENT),concurrencyNotice:!1,privacyPrivate:!1},n}return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentWillMount",value:function(){X.default.initStack(z.TARGETS.HOME,fe.default),X.default.initStack(z.TARGETS.CHARACTERS,pe.default),X.default.initStack(z.TARGETS.CAREER,Se.default),X.default.initStack(z.TARGETS.UPDATES,Te.default),X.default.initStack(z.TARGETS.STRIKETEAMS,be.default)}},{key:"componentDidMount",value:function(){var e,t,a;return regeneratorRuntime.async(function(n){for(;;)switch(n.prev=n.next){case 0:return s.AppState.addEventListener("change",this.handleAppStateChange),n.stop()}},null,this)}},{key:"componentWillUnmount",value:function(){s.AppState.removeEventListener("change",this.handleAppStateChange),K}}]),t}(r.Component);' +
    'G.default.register(function(e){if(-1===Object.values(W.ACTIONS).indexOf(e.actionType))if("API_ERROR"===e.actionType)m.default.trackException(e.data.message,!1);else{var t=x.default.getNucleusToken().nucleusId||"";m.default.trackEventWithCustomDimensionValues("API",e.actionType,{},{customDimension1:t,customDimension2:E.ENVIRONMENT})}});' +
    'a.exports=Ie},0);';

  let loadStrikeTeamsCalls = 0;
  let acceptedFlag = false;
  let curWindowDims = { width: 800, height: 1224 };
  const AppCtor = runModuleInVm(patchModule0(mod0Snippet), {
    39: {
      AsyncStorage: {
        getItem: async (k: string) => storage.get(k) ?? null,
        setItem: async (k: string, v: string) => {
          storage.set(k, v);
        },
      },
      UIManager: {},
      Animated: { View: 'AnimatedView' },
      Dimensions: { get: () => curWindowDims },
      DeviceEventEmitter: { addListener: () => ({ remove() {} }) },
      AppState: { addEventListener() {}, removeEventListener() {} },
      NativeModules: { RNPushNotification: { notificationsEnabled: true } },
    },
    363: {
      configure(cfg: any) {
        configuredOnNotification = cfg.onNotification;
      },
      requestPermissions() {
        requestPermCount++;
      },
      clearAllNotifications() {
        clearAllCount++;
      },
      cancelAllLocalNotifications() {
        cancelAllCount++;
      },
      cancelLocalNotifications(q: any) {
        cancelled.push(q);
      },
      scheduleLocalNotification(p: any) {
        scheduled.push(p);
      },
    },
    371: {
      t(key: string, vars?: Record<string, string>) {
        if (key === 'MissionCompleteModal_title') return 'Mission Complete';
        if (key === 'MissionListItem_pending_resolve') return `${vars?.team} awaiting debrief`;
        return key;
      },
    },
    424: {
      register(cb: (ev: any) => void) {
        registeredDispatcherCb = cb;
      },
    },
    522: {
      getOrbitToken: () => ({ sessionId: orbitSessionId }),
      getOrbitOffset: () => 0,
      getNucleusToken: () => ({ nucleusId: 'nuc-1' }),
    },
    2135: {
      setDeviceToken() {},
      setNotificationPromptedStatus() {},
      setNotificationAcceptedStatus(v: boolean) {
        acceptedFlag = v;
      },
    },
    2136: {
      hasDeviceToken: () => false,
      hasAcceptedNotifications: () => acceptedFlag,
      getNotificationSettings: () => ({ settings: notifSettings }),
    },
    2182: {
      default: {
        loadStrikeTeams: () => {
          loadStrikeTeamsCalls++;
        },
      },
    },
    2225: {
      default: {
        hasData: () => false,
        getStrikeTeams: () => teamsList,
      },
    },
    2226: {
      default: {
        endingIn: () => ({ asSeconds: () => 120 }),
        endingInUnix: () => ({ asSeconds: () => 120 }),
      },
    },
    2327: {
      default: {
        hasData: () => false,
        getMissions: () => [],
      },
    },
    999: {
      jump: (target: string) => jumpedTo.push(target),
    },
  }) as any;

  const app = new AppCtor();
  assert.equal(app.state.dimKey, 0);
  curWindowDims = { width: 1280, height: 744 };
  app.onDimensionsChange();
  assert.equal(app.state.dimKey, 1);
  // Tapping notification before Orbit login queues pending jump until onOrbitTokenSet
  configuredOnNotification!({ userInteraction: true });
  assert.equal(jumpedTo.length, 0);

  orbitSessionId = 'sid-live';
  app.onOrbitTokenSet();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(jumpedTo, ['STRIKETEAMS']);
  assert.equal(loadStrikeTeamsCalls, 1);
  // Healed missing accepted:true when OS notificationsEnabled is true
  assert.equal(requestPermCount, 1);
  assert.equal(acceptedFlag, true);
  assert.deepEqual(JSON.parse(storage.get('hasPromptedForNotifications')!), {
    seen: true,
    accepted: true,
  });

  // Foregrounding clears shade only, without cancelling pending alarms
  await app.clearPushNotifications();
  assert.equal(clearAllCount, 1);
  assert.equal(cancelAllCount, 0);

  // Now mark StrikeTeamStore as having data and dispatch SENT_SQUAD_ON_MISSION
  const AppCtorWithData = runModuleInVm(patchModule0(mod0Snippet), {
    39: {
      AsyncStorage: { getItem: async () => null, setItem: async () => {} },
      UIManager: {},
      Animated: { View: 'AnimatedView' },
      Dimensions: { get: () => curWindowDims },
      DeviceEventEmitter: { addListener: () => ({ remove() {} }) },
      AppState: { addEventListener() {}, removeEventListener() {} },
      NativeModules: { RNPushNotification: { notificationsEnabled: true } },
    },
    363: {
      configure() {},
      requestPermissions() {},
      clearAllNotifications() {},
      cancelAllLocalNotifications() {
        cancelAllCount++;
      },
      cancelLocalNotifications(q: any) {
        cancelled.push(q);
      },
      scheduleLocalNotification(p: any) {
        scheduled.push(p);
      },
    },
    371: {
      t(key: string, vars?: Record<string, string>) {
        if (key === 'MissionCompleteModal_title') return 'Mission Complete';
        if (key === 'MissionListItem_pending_resolve') return `${vars?.team} awaiting debrief`;
        return key;
      },
    },
    424: {
      register(cb: (ev: any) => void) {
        registeredDispatcherCb = cb;
      },
    },
    522: {
      getOrbitToken: () => ({ sessionId: 'sid-live' }),
      getOrbitOffset: () => 0,
      getNucleusToken: () => ({ nucleusId: 'nuc-1' }),
    },
    2135: { setDeviceToken() {}, setNotificationPromptedStatus() {}, setNotificationAcceptedStatus() {} },
    2136: {
      hasDeviceToken: () => true,
      hasAcceptedNotifications: () => true,
      getNotificationSettings: () => ({ settings: notifSettings }),
    },
    2182: { default: { loadStrikeTeams() {} } },
    2225: { default: { hasData: () => true, getStrikeTeams: () => teamsList } },
    2226: {
      default: {
        endingIn: () => ({ asSeconds: () => 90 }),
        endingInUnix: () => ({ asSeconds: () => 90 }),
      },
    },
    2327: { default: { hasData: () => false, getMissions: () => [] } },
    999: { jump() {} },
  });
  assert.ok(AppCtorWithData);

  registeredDispatcherCb!({ actionType: 'SENT_SQUAD_ON_MISSION' });
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(scheduled.length, 1);
  assert.match(scheduled[0].id, /^\d{6}$/);
  assert.equal(scheduled[0].title, 'Mission Complete: Outlaw Siege');
  assert.equal(scheduled[0].message, 'Alpha awaiting debrief');
  assert.equal(cancelled.length, 1); // squad-bravo idle -> cancelled

  notifSettings = { striketeam: false };
  registeredDispatcherCb!({ actionType: 'SET_NOTIFICATION_SETTINGS' });
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(cancelAllCount, 1);

  // Module 2159 persists accepted:e in Onboarding
  const mod2159Snippet =
    '__d(function(e,t,a,l){var n=t(39),o={default:t(363)},u={default:t(2136)},c={default:t(2135)},x={default:t(522)};' +
    'function Onboarding(){var a={};a.dismissOnboarding=function(){var e=arguments.length>0&&void 0!==arguments[0]&&arguments[0];try{n.AsyncStorage.setItem("hasPromptedForNotifications",JSON.stringify({seen:!0}))}catch(e){}var a=u.default.getCustomSettings(),l=a.settings;l.seenOnboarding=!0,c.default.setCustomSettings(x.default.getOrbitToken().sessionId,l),e&&o.default.requestPermissions()};return a}' +
    'a.exports=Onboarding},2159);';
  let savedOnboarding = '';
  let accepted2159: boolean | null = null;
  const Onb = runModuleInVm(patchModule2159(mod2159Snippet), {
    39: { AsyncStorage: { setItem: (_k: string, v: string) => (savedOnboarding = v) } },
    363: { requestPermissions() {} },
    2136: { getCustomSettings: () => ({ settings: {} }) },
    2135: {
      setCustomSettings() {},
      setNotificationPromptedStatus() {},
      setNotificationAcceptedStatus(v: boolean) {
        accepted2159 = v;
      },
    },
    522: { getOrbitToken: () => ({ sessionId: 'sid-1' }) },
  }) as any;
  Onb().dismissOnboarding(true);
  assert.deepEqual(JSON.parse(savedOnboarding), { seen: true, accepted: true });
  assert.equal(accepted2159, true);

  // Module 2135 persists localNotificationSettings and dispatches SET_NOTIFICATION_SETTINGS even on Orbit 500
  const mod2135Snippet =
    '__d(function(e,t,a,n){Object.defineProperty(n,"__esModule",{value:!0});' +
    'var r=t(424),s=babelHelpers.interopRequireDefault(r),i=t(430),' +
    'c=function(){function e(){}return babelHelpers.createClass(e,null,[' +
    '{key:"loadNotificationCategories",value:function(e){var t,a,n;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return r.next=2,regeneratorRuntime.awrap((0,i.GetNotificationCategories)().setOrbitSID(e).fetch());case 2:if(t=r.sent,!t.ok){r.next=19;break}return r.next=6,regeneratorRuntime.awrap(t.json());case 6:a=r.sent,n="LOAD_NOTIFICATION_CATEGORIES",s.default.dispatch({actionType:n,data:a}),r.next=20;break;case 19:s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});case 20:case"end":return r.stop()}},null,this)}},' +
    '{key:"loadNotificationSettings",value:function(e){var t,a,n;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return r.next=2,regeneratorRuntime.awrap((0,i.GetUserSettingsNotification)().setOrbitSID(e).fetch());case 2:if(t=r.sent,!t.ok){r.next=19;break}return r.next=6,regeneratorRuntime.awrap(t.json());case 6:a=r.sent,n="LOAD_NOTIFICATION_SETTINGS",s.default.dispatch({actionType:n,data:a}),r.next=20;break;case 19:s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});case 20:case"end":return r.stop()}},null,this)}},' +
    '{key:"loadInitialNotificationSettings",value:function(e){var t,a,n,r,c,T=!0;return regeneratorRuntime.async(function(o){for(;;)switch(o.prev=o.next){case 0:return o.next=2,regeneratorRuntime.awrap((0,i.GetUserSettingsNotification)().setOrbitSID(e).fetch());case 2:return t=o.sent,o.next=5,regeneratorRuntime.awrap((0,i.GetNotificationCategories)().setOrbitSID(e).fetch());case 5:a=o.sent;if(!t.ok||!a.ok){o.next=26;break}return o.next=18,regeneratorRuntime.awrap(t.json());case 18:return n=o.sent,o.next=21,regeneratorRuntime.awrap(a.json());case 21:r=o.sent,c="LOAD_INITIAL_NOTIFICATION_SETTINGS",s.default.dispatch({actionType:c,data:{settings:n,categories:r}}),o.next=27;break;case 26:T||s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});case 27:case"end":return o.stop()}},null,this)}},' +
    '{key:"setNotificationSettings",value:function(e,a,n,r,c){var t;return regeneratorRuntime.async(function(T){for(;;)switch(T.prev=T.next){case 0:return T.next=2,regeneratorRuntime.awrap((0,i.PutUserSettingsNotification)().setOrbitSID(e).setSettings(a).setDeviceToken(n).setLanguage(r).fetch());case 2:t=T.sent,t.ok?s.default.dispatch({actionType:"SET_NOTIFICATION_SETTINGS",data:{deviceToken:n,language:r,settings:a}}):c||s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});case 4:case"end":return T.stop()}},null,this)}}' +
    ']),e}();n.default=c},2135);';
  const dispatches2135: any[] = [];
  const local2135 = new Map<string, string>();
  const captured2135 = runModuleInVm(patchModule2135(mod2135Snippet), {
    39: {
      AsyncStorage: {
        getItem: async (k: string) => local2135.get(k) ?? null,
        setItem: async (k: string, v: string) => {
          local2135.set(k, v);
        },
      },
    },
    424: { dispatch: (ev: any) => dispatches2135.push(ev) },
    430: {
      GetNotificationCategories: () => ({ setOrbitSID: () => ({ fetch: async () => ({ ok: false, status: 500 }) }) }),
      GetUserSettingsNotification: () => ({ setOrbitSID: () => ({ fetch: async () => ({ ok: false, status: 500 }) }) }),
      PutUserSettingsNotification: () => ({
        setOrbitSID() {
          return this;
        },
        setSettings() {
          return this;
        },
        setDeviceToken() {
          return this;
        },
        setLanguage() {
          return this;
        },
        fetch: async () => ({ ok: false, status: 500 }),
      }),
    },
  });
  await captured2135.default.setNotificationSettings('sid-1', { striketeam: false }, 'android:local-1', 'en', false);
  assert.equal(dispatches2135.at(-1)?.actionType, 'SET_NOTIFICATION_SETTINGS');
  assert.deepEqual(JSON.parse(local2135.get('localNotificationSettings')!), { striketeam: false });

  // Module 2184 subscribes to devicetoken_settings
  const mod2184Snippet =
    '__d(function(e,t,i,a){var n=t(12),y={default:t(2136)};' +
    'var L=function(e){function t(){var a={onSettingsChange(){},initializeData(){}};return a}' +
    'return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentDidMount",value:function(){y.default.addChangeListener(this.onSettingsChange,"notification_change"),y.default.addChangeListener(this.onSettingsChange,"notification_categories"),this.initializeData(),this.onSettingsChange()}},{key:"componentWillUnmount",value:function(){y.default.removeChangeListener(this.onSettingsChange,"notification_change"),y.default.removeChangeListener(this.onSettingsChange,"notification_categories")}}]),t}(n.Component);' +
    'i.exports=L},2184);';
  const added2184: string[] = [];
  const removed2184: string[] = [];
  const Screen2184 = runModuleInVm(patchModule2184(mod2184Snippet), {
    12: { Component: function Component() {} },
    2136: {
      addChangeListener: (_fn: any, ev: string) => added2184.push(ev),
      removeChangeListener: (_fn: any, ev: string) => removed2184.push(ev),
    },
  }) as any;
  const s2184 = new Screen2184();
  Screen2184.prototype.componentDidMount.call(s2184);
  Screen2184.prototype.componentWillUnmount.call(s2184);
  assert.ok(added2184.includes('devicetoken_settings'));
  assert.ok(removed2184.includes('devicetoken_settings'));

  // Dynamic Dimensions + StyleSheetRegistry in-place refresh without reload
  let mockWin = { width: 1280, height: 744 };
  const dimCbs: Array<() => void> = [];
  const styleReg = new Map<number, any>();
  let nextStyleId = 1;
  const sampleMod =
    '__d(function(e,t,a,n){var l=t(39),ie=l.Dimensions.get("window"),re=ie.width,le=ie.height,oe=re-80,ue=l.StyleSheet.create({cardWrapper:{width:oe,height:le}});a.exports={getCardWidth:function(){return oe},styles:ue}},2349);';
  const dynRes = patchModuleDynamicDimensions(sampleMod, 2349);
  assert.equal(dynRes.patched, true);
  const exported2349 = runModuleInVm(dynRes.line, {
    39: {
      Dimensions: {
        get: () => mockWin,
        _onDim: (fn: () => void) => {
          dimCbs.push(fn);
          return fn;
        },
      },
      StyleSheet: {
        createDynamic(fn: () => Record<string, any>) {
          const initial = fn();
          const ids: Record<string, number> = {};
          for (const k of Object.keys(initial)) {
            const id = nextStyleId++;
            styleReg.set(id, initial[k]);
            ids[k] = id;
          }
          dimCbs.push(() => {
            const updated = fn();
            for (const k of Object.keys(updated)) {
              styleReg.set(ids[k], updated[k]);
            }
          });
          return ids;
        },
      },
    },
  });
  assert.equal(exported2349.getCardWidth(), 1200);
  assert.deepEqual({ ...styleReg.get(exported2349.styles.cardWrapper) }, { width: 1200, height: 744 });
  mockWin = { width: 800, height: 1224 };
  for (const cb of dimCbs) cb();
  assert.equal(exported2349.getCardWidth(), 720);
  assert.deepEqual({ ...styleReg.get(exported2349.styles.cardWrapper) }, { width: 720, height: 1224 });
});

test('apkSigner generates valid v1 + v2 APK Signature Block 42 archive', async () => {
  const key = await generateSigningKey('Test Signer');
  assert.equal(key.certSha256Hex.length, 64);

  const manifestSample = new TextEncoder().encode('dummy-manifest');
  const arscSample = new Uint8Array([0x02, 0x00, 0x0c, 0x00]);
  const signedBytes = await signApkV1AndV2(
    [
      {
        item: { kind: 'data', name: 'AndroidManifest.xml', data: manifestSample, method: 8 },
        uncompressedSha256Base64: 'x',
      },
      {
        item: { kind: 'data', name: 'resources.arsc', data: arscSample, method: 0 },
        uncompressedSha256Base64: 'y',
      },
    ],
    key,
  );

  const parsed = parseZip(signedBytes);
  assert.ok(parsed.some((e) => e.name === 'META-INF/MANIFEST.MF'));
  assert.ok(parsed.some((e) => e.name === 'META-INF/CERT.SF'));
  assert.ok(parsed.some((e) => e.name === 'META-INF/CERT.RSA'));
  const arsc = parsed.find((e) => e.name === 'resources.arsc')!;
  assert.equal(arsc.dataOffset % 4, 0);
  const eocdOff = signedBytes.length - 22;
  const cdOffset = new DataView(signedBytes.buffer, signedBytes.byteOffset, signedBytes.byteLength).getUint32(
    eocdOff + 16,
    true,
  );
  const magic = new TextDecoder().decode(signedBytes.subarray(cdOffset - 16, cdOffset));
  assert.equal(magic, 'APK Sig Block 42');
});

if (fs.existsSync(ORIG_APK_PATH)) {
  test('local baseline v1.18.1 APK patches end-to-end and passes aapt2, zipalign, dexdump, and apksigner v1/v2', async () => {
    const manifestPath = path.join(ROOT, 'public', 'patch-pack', 'manifest.json');
    const packPath = path.join(ROOT, 'public', 'patch-pack', 'arm64-pack.bin');
    const origBytes = new Uint8Array(fs.readFileSync(ORIG_APK_PATH));
    const patchPackManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as PatchPackManifest;
    const patchPackBin = new Uint8Array(fs.readFileSync(packPath));

    const res = await patchApk({ apkBytes: origBytes, patchPackManifest, patchPackBin });
    assert.ok(res.stats.totalMs < 15000, `Expected fast patching (<15s), got ${res.stats.totalMs}ms`);
    assert.equal(res.stats.nativeLibsInjected, 14);
    assert.equal(res.stats.minSdkVersion, 21);
    assert.equal(res.stats.targetSdkVersion, 34);

    const parsed = parseZip(res.apkBytes);
    assert.ok(parsed.some((e) => e.name === 'classes.dex'));
    assert.ok(parsed.some((e) => e.name === 'classes2.dex'));
    assert.equal(parsed.filter((e) => /^lib\/(armeabi-v7a|x86)\//.test(e.name)).length, 0);
    assert.equal(parsed.filter((e) => /^lib\/arm64-v8a\//.test(e.name)).length, 14);

    const arsc = parsed.find((e) => e.name === 'resources.arsc')!;
    assert.equal(arsc.method, 0);
    assert.equal(arsc.dataOffset % 4, 0);
    assert.equal(arsc.crc32, crc32(inflateEntry(arsc)));

    const bundleEntry = parsed.find((e) => e.name === 'assets/index.android.bundle')!;
    assert.ok(bundleEntry, 'Patched APK must include assets/index.android.bundle');
    const patchedBundleLines = new TextDecoder('utf-8').decode(inflateEntry(bundleEntry)).split('\n');
    for (const moduleId of [
      0, 45, 72, 74, 420, 527, 529, 536, 2135, 2147, 2159, 2160, 2182, 2184, 2225, 2226, 2302,
      2349, 2415, 2466, 2467, 2469,
    ]) {
      const modLine = patchedBundleLines.find((l) => l.endsWith(`,${moduleId});`));
      assert.ok(modLine, `Patched bundle must contain Module ${moduleId}`);
      new vm.Script(modLine);
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mea-e2e-'));
    try {
      const outApk = path.join(tmpDir, 'patched.apk');
      fs.writeFileSync(outApk, res.apkBytes);

      if (fs.existsSync(AAPT2)) {
        const badging = execFileSync(AAPT2, ['dump', 'badging', outApk], { encoding: 'utf8' });
        assert.match(badging, /name='com\.ea\.gp\.masseffectandromedacompanion'/);
        assert.match(badging, /versionCode='11801'/);
        assert.match(badging, /minSdkVersion:'21'/);
        assert.match(badging, /targetSdkVersion:'34'/);
        assert.match(badging, /uses-permission: name='android\.permission\.POST_NOTIFICATIONS'/);
        assert.match(badging, /uses-library-not-required:'org\.apache\.http\.legacy'/);
        assert.match(badging, /native-code:\s*'arm64-v8a'/);

        const xmltree = execFileSync(AAPT2, ['dump', 'xmltree', outApk, '--file', 'AndroidManifest.xml'], {
          encoding: 'utf8',
        });
        assert.match(xmltree, /E: queries[\s\S]*?scheme\(0x01010027\)="https"[\s\S]*?scheme\(0x01010027\)="http"/);
        assert.match(xmltree, /supports-screens[\s\S]*?resizeable\(0x0101028d\)=true/);
        assert.match(xmltree, /usesCleartextTraffic\(0x010104ec\)=true/);
        assert.match(xmltree, /resizeableActivity\(0x010104f6\)=true/);
        assert.doesNotMatch(xmltree, /screenOrientation\(0x0101001e\)=/);
        assert.match(xmltree, /MainActivity[\s\S]*?exported\(0x01010010\)=true/);
        assert.match(xmltree, /MainActivity[\s\S]*?configChanges\(0x0101001f\)=0x00000db0/);
        assert.match(xmltree, /AnalyticsReceiver[\s\S]*?enabled\(0x0101000e\)=false[\s\S]*?exported\(0x01010010\)=false/);
        assert.match(xmltree, /AnalyticsService[\s\S]*?enabled\(0x0101000e\)=false[\s\S]*?exported\(0x01010010\)=false/);
        assert.match(xmltree, /CampaignTrackingReceiver[\s\S]*?enabled\(0x0101000e\)=false[\s\S]*?exported\(0x01010010\)=false/);
        assert.match(xmltree, /RNPushNotificationBootEventReceiver[\s\S]*?exported\(0x01010010\)=false/);
        assert.match(xmltree, /InstabugFeedbackActivity[\s\S]*?exported\(0x01010010\)=false/);
        assert.match(xmltree, /InstabugNetworkReceiver[\s\S]*?enabled\(0x0101000e\)=false[\s\S]*?exported\(0x01010010\)=false/);
      }

      if (fs.existsSync(ZIPALIGN)) {
        execFileSync(ZIPALIGN, ['-c', '4', outApk], { encoding: 'utf8' });
      }

      if (fs.existsSync(DEXDUMP)) {
        for (const dexName of ['classes.dex', 'classes2.dex']) {
          const entry = parsed.find((e) => e.name === dexName)!;
          const dexFile = path.join(tmpDir, dexName);
          fs.writeFileSync(dexFile, inflateEntry(entry));
          execFileSync(DEXDUMP, ['-c', dexFile], { encoding: 'utf8' });
        }
      }

      if (fs.existsSync(APKSIGNER)) {
        const verifyOut = execFileSync('cmd.exe', ['/c', APKSIGNER, 'verify', '--verbose', outApk], {
          encoding: 'utf8',
        });
        assert.match(verifyOut, /Verifies/);
        assert.match(verifyOut, /Verified using v1 scheme \(JAR signing\):\s+true/);
        assert.match(verifyOut, /Verified using v2 scheme \(APK Signature Scheme v2\):\s+true/);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
}
