const UTF8_DECODER = new TextDecoder('utf-8');
const UTF8_ENCODER = new TextEncoder();

const ON_LOGIN_ERROR_TARGET =
  'n.onLoginError=function(){n.clearStateandResetTimer(!0),n.props.auto||v.default.push(L.TARGETS.PARENT,F.default,{target:L.TARGETS.PARENT,message:"LoginFlow_nucleus_error",onClose:function(){v.default.pop(L.TARGETS.PARENT),v.default.jumpReset(),v.default.jump(L.TARGETS.HOME)}}),n.props.onLoginError&&n.props.onLoginError()}';

const ON_LOGIN_ERROR_REPLACEMENT =
  'n.onLoginError=function(e){if(e&&e.nativeEvent){var t=String(e.nativeEvent.url||""),a=String(e.nativeEvent.description||"");if(-999===e.nativeEvent.code||/ERR_ABORTED/i.test(a)||/^(?:https?:\\/\\/localhost)(?:[\\/:?#]|$)/i.test(t)||/^https?:\\/\\/(?:[a-z0-9-]+\\.)*help\\.ea\\.com(?:[:\\/?#]|$)/i.test(t)||/^https:\\/\\/www\\.ea\\.com\\/login_check(?:[\\/:?#]|$)/i.test(t))return}n.clearStateandResetTimer(!0),n.props.auto||v.default.push(L.TARGETS.PARENT,F.default,{target:L.TARGETS.PARENT,message:"LoginFlow_nucleus_error",onClose:function(){v.default.pop(L.TARGETS.PARENT),v.default.jumpReset(),v.default.jump(L.TARGETS.HOME)}}),n.props.onLoginError&&n.props.onLoginError()}';

const ON_NAV_STATE_TARGET =
  'n.onNavigationStateChange=function(e){if(new RegExp("^"+p.NUCLEUS_REDIRECT_ANDROID).exec(e.url)){var t=new RegExp("code=([^&?]*)"),a=t.exec(e.url);if(a){var r=a.slice(1)[0];if(new RegExp("state=([^&?]*)").exec(e.url).slice(1)[0]!==te)return void n.onLoginError();n.setState({code:r,login:!0})}else n.unauthenticate()}else e.url.indexOf("login")>-1||e.url.indexOf("about:blank")>-1||e.url.indexOf("funcaptcha")>-1||e.url.indexOf("ea.com")>-1||e.url.indexOf("google")>-1?n.setState({login:!0}):e.url.indexOf("http")>-1?(n.setState({login:!1,externalPage:!0}),l.Linking.canOpenURL(e.url).then(function(t){return t?l.Linking.openURL(e.url):null})):n.setState({login:!1});n.props.onNavStateChange&&n.props.onNavStateChange(e)}';

const ON_NAV_STATE_REPLACEMENT =
  'n.onNavigationStateChange=function(e){if(!e||!e.url)return;if(n.state&&n.state.code&&"NA"!==n.state.code)return;if(/^https?:\\/\\/(?:[a-z0-9-]+\\.)*help\\.ea\\.com(?:[:\\/?#]|$)/i.test(e.url)||/^https:\\/\\/www\\.ea\\.com\\/login_check(?:[\\/:?#]|$)/i.test(e.url)){n.ssoBootstrapped||(n.ssoBootstrapped=!0,n.setState({url:ee(m.default.locale())+"&state="+te,login:!1}))}else if(new RegExp("^"+p.NUCLEUS_REDIRECT_ANDROID+"(?:[/:?#]|$)").exec(e.url)||/^https?:\\/\\/localhost(?:[\\/:?#]|$)/i.test(e.url)){var t=new RegExp("code=([^&?#]*)"),a=t.exec(e.url);if(a&&a[1]){var r=a[1],s=new RegExp("state=([^&?#]*)").exec(e.url);if(!s||s[1]!==te)return void n.onLoginError();n.setState({code:r,login:!0})}else if(/[?&]error=/.test(e.url))n.onLoginError();else n.unauthenticate()}else /^https?:\\/\\//i.test(e.url)||0===e.url.indexOf("about:blank")||0===e.url.indexOf("data:")?n.setState({login:!0}):n.setState({login:!1});n.props.onNavStateChange&&n.props.onNavStateChange(e)}';

const CONSTRUCTOR_STATE_TARGET =
  'n.state=babelHelpers.extends(n.getStateFromStores(),{url:ee(m.default.locale())+"&state="+te,code:"NA",progress:0,showView:!0,loading:!0,login:!1,externalPage:!1,unauth:e.unauth}),n}';

const CONSTRUCTOR_STATE_REPLACEMENT =
  'n.ssoBootstrapped=!1,n.ssoBootstrapUrl=p.NUCLEUS_ACCOUNTS_URL+"/connect/auth?client_id=origin_CE&nonce=nonce&response_type=code&display=web2/login&theme=eahelp&locale="+(0,g.convertToNucleusLocale)(m.default.locale())+"&redirect_uri=https%3A%2F%2Fhelp.ea.com%2F_data%2Fplayershell%2Fauth%2Fcallback%3FtargetPage%3Dhttps%253A%252F%252Fhelp.ea.com%252F",n.state=babelHelpers.extends(n.getStateFromStores(),{url:n.ssoBootstrapUrl,code:"NA",progress:0,showView:!0,loading:!0,login:!1,externalPage:!1,unauth:e.unauth}),n}';

interface ModuleReplacementSpec {
  label: string;
  target: string;
  replacement: string;
}

interface ModulePatchSpec {
  moduleId: number;
  moduleName: string;
  replacements: readonly ModuleReplacementSpec[];
}

const MODULE_0_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'configureNotificationTap',
    target:
      'c.default.configure({onRegister:function(e){var t=e.os,a=e.token,n=t+":"+a;F.default.setDeviceToken(n)},onNotification:function(){},senderID:E.ANDROID_GCM,permissions:{alert:!0,badge:!0,sound:!0},popInitialNotification:!0,requestPermissions:!1});',
    replacement:
      '(c.default._pendingStJump=!1,c.default._stStore=t(2225),c.default._stAct=t(2182),c.default.configure({onRegister:function(e){var t=e.os,a=e.token,n=t+":"+a;F.default.setDeviceToken(n)},onNotification:function(e){e&&e.userInteraction&&(x.default.getOrbitToken().sessionId?X.default.jump(z.TARGETS.STRIKETEAMS):c.default._pendingStJump=!0)},senderID:E.ANDROID_GCM,permissions:{alert:!0,badge:!0,sound:!0},popInitialNotification:!0,requestPermissions:!1}));',
  },
  {
    label: 'orbitTokenAndPermissions',
    target:
      'n.onOrbitTokenSet=function(){n.setState({invalidState:!1}),n.updateOrbitPresence(),n.requestPushNotificationPermissions()},n.requestPushNotificationPermissions=function(){var e,t,r,i;return regeneratorRuntime.async(function(a){for(;;)switch(a.prev=a.next){case 0:if(j.default.hasDeviceToken()){a.next=19;break}return e=!1,t=!1,a.prev=3,a.next=6,regeneratorRuntime.awrap(s.AsyncStorage.getItem("hasPromptedForNotifications"));case 6:r=a.sent,i=JSON.parse(r),e=i&&i.seen,t=i&&i.accepted,a.next=14;break;case 12:a.prev=12,a.t0=a.catch(3);case 14:e&&t&&c.default.requestPermissions(),F.default.setNotificationPromptedStatus(e),F.default.setNotificationAcceptedStatus(t),a.next=20;break;case 19:n.setDeviceTokenSettings();case 20:case"end":return a.stop()}},null,a,[[3,12]])}',
    replacement:
      'n.onOrbitTokenSet=function(){n.setState({invalidState:!1}),n.updateOrbitPresence(),n.requestPushNotificationPermissions();var e=x.default.getOrbitToken().sessionId;e&&c.default._stStore&&!c.default._stStore.default.hasData()&&c.default._stAct.default.loadStrikeTeams(e),c.default._pendingStJump&&e&&(c.default._pendingStJump=!1,X.default.jump(z.TARGETS.STRIKETEAMS))},n.requestPushNotificationPermissions=function(){var e,t,r,i;return regeneratorRuntime.async(function(a){for(;;)switch(a.prev=a.next){case 0:if(j.default.hasDeviceToken()){a.next=19;break}return e=!1,t=!1,a.prev=3,a.next=6,regeneratorRuntime.awrap(s.AsyncStorage.getItem("hasPromptedForNotifications"));case 6:r=a.sent,i=JSON.parse(r),e=!!(i&&i.seen),t=!!(i&&i.accepted),e&&i&&void 0===i.accepted&&s.NativeModules.RNPushNotification&&s.NativeModules.RNPushNotification.notificationsEnabled&&(t=!0,s.AsyncStorage.setItem("hasPromptedForNotifications",JSON.stringify({seen:!0,accepted:!0}))),a.next=14;break;case 12:a.prev=12,a.t0=a.catch(3);case 14:e&&t&&c.default.requestPermissions(),F.default.setNotificationPromptedStatus(e),F.default.setNotificationAcceptedStatus(t),a.next=20;break;case 19:n.setDeviceTokenSettings();case 20:case"end":return a.stop()}},null,a,[[3,12]])}',
  },
  {
    label: 'clearTrayOnlyOnResume',
    target:
      'n.clearPushNotifications=function(){return regeneratorRuntime.async(function(e){for(;;)switch(e.prev=e.next){case 0:c.default.cancelAllLocalNotifications();case 1:case"end":return e.stop()}},null,a)}',
    replacement:
      'n.clearPushNotifications=function(){return regeneratorRuntime.async(function(e){for(;;)switch(e.prev=e.next){case 0:c.default.clearAllNotifications();case 1:case"end":return e.stop()}},null,a)}',
  },
  {
    label: 'liveDimensionsAndNavPreservation',
    target:
      'n.renderScene=function(e){return e.scenes.map(function(t){var a=babelHelpers.extends({},e,{scene:t});return t.route.view.isAnimated?i.default.createElement(t.route.view,babelHelpers.extends({},a,t.route.props,{key:t.key})):i.default.createElement(s.Animated.View,{style:[Y.default.scene,(0,Q.slideInRightOutLeft)(a)],key:t.key},i.default.createElement(t.route.view,babelHelpers.extends({},a,t.route.props)))})},s.UIManager.setLayoutAnimationEnabledExperimental&&s.UIManager.setLayoutAnimationEnabledExperimental(!0),GLOBAL.originalXMLHttpRequest&&(GLOBAL.XMLHttpRequest=GLOBAL.originalXMLHttpRequest),X.default.initStack(z.TARGETS.PARENT,le.default,{checkAuth:!0}),n.state={appStateActive:!0,isConnected:!0,navState:K.default.getStateFor(z.TARGETS.PARENT),concurrencyNotice:!1,privacyPrivate:!1},n}return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentWillMount",value:function(){X.default.initStack(z.TARGETS.HOME,fe.default),X.default.initStack(z.TARGETS.CHARACTERS,pe.default),X.default.initStack(z.TARGETS.CAREER,Se.default),X.default.initStack(z.TARGETS.UPDATES,Te.default),X.default.initStack(z.TARGETS.STRIKETEAMS,be.default)}},{key:"componentDidMount",value:function(){var e,t,a;return regeneratorRuntime.async(function(n){for(;;)switch(n.prev=n.next){case 0:return s.AppState.addEventListener("change",this.handleAppStateChange),',
    replacement:
      'n._lastW="undefined"!=typeof Ce?Ce:0,n._lastH="undefined"!=typeof Pe?Pe:0,n.onDimensionsChange=function(){var e=s.Dimensions&&s.Dimensions.get?s.Dimensions.get("window"):null;e&&(e.width!==n._lastW||e.height!==n._lastH)&&(n._lastW=e.width,n._lastH=e.height,n.setState({dimKey:(n.state.dimKey||0)+1}))},n.renderScene=function(e){return e.scenes.map(function(t){var a=babelHelpers.extends({},e,{scene:t}),r=t.route.view===le.default||t.route.view===ie.default||t.route.view&&"MissionCompleteModal"===t.route.view.screenName?t.key:t.key+"_"+(n.state.dimKey||0);return t.route.view.isAnimated?i.default.createElement(t.route.view,babelHelpers.extends({},a,t.route.props,{key:r})):i.default.createElement(s.Animated.View,{style:[Y.default.scene,(0,Q.slideInRightOutLeft)(a)],key:r},i.default.createElement(t.route.view,babelHelpers.extends({},a,t.route.props)))})},s.UIManager.setLayoutAnimationEnabledExperimental&&s.UIManager.setLayoutAnimationEnabledExperimental(!0),GLOBAL.originalXMLHttpRequest&&(GLOBAL.XMLHttpRequest=GLOBAL.originalXMLHttpRequest),(!x.default.getOrbitToken().sessionId||!K.default.getStateFor(z.TARGETS.PARENT).routes[0].view)&&X.default.initStack(z.TARGETS.PARENT,le.default,{checkAuth:!0}),n.state={appStateActive:!0,isConnected:!0,navState:K.default.getStateFor(z.TARGETS.PARENT),concurrencyNotice:!1,privacyPrivate:!1,dimKey:0},n}return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentWillMount",value:function(){K.default.getStateFor(z.TARGETS.HOME).routes[0].view||(X.default.initStack(z.TARGETS.HOME,fe.default),X.default.initStack(z.TARGETS.CHARACTERS,pe.default),X.default.initStack(z.TARGETS.CAREER,Se.default),X.default.initStack(z.TARGETS.UPDATES,Te.default),X.default.initStack(z.TARGETS.STRIKETEAMS,be.default))}},{key:"componentDidMount",value:function(){var e,t,a;return regeneratorRuntime.async(function(n){for(;;)switch(n.prev=n.next){case 0:return this._dimSub=s.DeviceEventEmitter&&s.DeviceEventEmitter.addListener?s.DeviceEventEmitter.addListener("didUpdateDimensions",this.onDimensionsChange):null,s.AppState.addEventListener("change",this.handleAppStateChange),',
  },
  {
    label: 'unmountDimensionsSub',
    target:
      '{key:"componentWillUnmount",value:function(){s.AppState.removeEventListener("change",this.handleAppStateChange),',
    replacement:
      '{key:"componentWillUnmount",value:function(){this._dimSub&&this._dimSub.remove&&this._dimSub.remove(),s.AppState.removeEventListener("change",this.handleAppStateChange),',
  },
  {
    label: 'syncLocalStrikeTeamAlarms',
    target:
      'G.default.register(function(e){if(-1===Object.values(W.ACTIONS).indexOf(e.actionType))if("API_ERROR"===e.actionType)m.default.trackException(e.data.message,!1);else{var t=x.default.getNucleusToken().nucleusId||"";m.default.trackEventWithCustomDimensionValues("API",e.actionType,{},{customDimension1:t,customDimension2:E.ENVIRONMENT})}})',
    replacement:
      '(function(){var _stNotifId=function(e){for(var t=2166136261,a="st:"+String(e),n=0;n<a.length;n++)t^=a.charCodeAt(n),t=Math.imul(t,16777619);return String(100000+(t>>>0)%800000)},_stSyncTimer=null,_syncStNotifs=function(){_stSyncTimer=null;try{var e=t(2225).default,a=t(2327).default,n=t(2226).default;if(!x.default.getOrbitToken().sessionId||!j.default.hasAcceptedNotifications()&&!j.default.hasDeviceToken())return void c.default.cancelAllLocalNotifications();var r=j.default.getNotificationSettings().settings||{};if(!1===r.striketeam||!1===r.striketeam_mission_complete)return void c.default.cancelAllLocalNotifications();if(!e.hasData())return;var i=e.getStrikeTeams()||[],s=a.hasData()?a.getMissions()||[]:[],l=x.default.getOrbitOffset()||0;i.forEach(function(e){if(!e||!e.id)return;var t=_stNotifId(e.id);if(!e.mission||!e.mission.finishTime)return void c.default.cancelLocalNotifications({id:t});var a=isNaN(e.mission.finishTime)?n.endingIn(e.mission.finishTime,l):n.endingInUnix(e.mission.finishTime,l),r=a?a.asSeconds():0;if(!(r>0))return void c.default.cancelLocalNotifications({id:t});var i=e.mission.liveMission&&e.mission.liveMission.descriptor&&e.mission.liveMission.descriptor.locName;if(!i&&e.mission.name){var o=s.find(function(t){return t&&t.name===e.mission.name});o&&o.descriptor&&(i=o.descriptor.locName)}var u=h.default.t("MissionCompleteModal_title")+(i?": "+i:""),d=h.default.t("MissionListItem_pending_resolve",{team:e.name||""});c.default.scheduleLocalNotification({id:t,fireDate:Date.now()+Math.ceil(1e3*r),title:u,message:d,ticker:d,playSound:!0,vibrate:!0})})}catch(e){}},_queueStSync=function(){_stSyncTimer&&clearTimeout(_stSyncTimer),_stSyncTimer=setTimeout(_syncStNotifs,50)};G.default.register(function(e){if("RETIRE_STRIKE_TEAM"===e.actionType&&e.data&&c.default.cancelLocalNotifications({id:_stNotifId(e.data)}),"CLEAR_ALL_STORES"===e.actionType||"CLEAR_STRIKE_TEAM_STORE"===e.actionType?(_stSyncTimer&&clearTimeout(_stSyncTimer),c.default.cancelAllLocalNotifications()):("LOAD_STRIKE_TEAMS"===e.actionType||"SENT_SQUAD_ON_MISSION"===e.actionType||"FINISHED_SQUADS_MISSION"===e.actionType||"LOAD_MISSIONS"===e.actionType||"SET_NOTIFICATION_SETTINGS"===e.actionType||"LOAD_NOTIFICATION_SETTINGS"===e.actionType||"LOAD_INITIAL_NOTIFICATION_SETTINGS"===e.actionType||"SET_ACCEPTED_STATUS"===e.actionType||"SET_DEVICE_TOKEN"===e.actionType)&&_queueStSync(),-1===Object.values(W.ACTIONS).indexOf(e.actionType))if("API_ERROR"===e.actionType)m.default.trackException(e.data.message,!1);else{var t=x.default.getNucleusToken().nucleusId||"";m.default.trackEventWithCustomDimensionValues("API",e.actionType,{},{customDimension1:t,customDimension2:E.ENVIRONMENT})}})})()',
  },
];

const MODULE_2135_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'localNotifStorageBindings',
    target: 'var r=t(424),s=babelHelpers.interopRequireDefault(r),i=t(430),',
    replacement:
      'var _as=t(39).AsyncStorage,_defCats={categories:[{name:"striketeam"},{name:"striketeam_mission_complete"}]},r=t(424),s=babelHelpers.interopRequireDefault(r),i=t(430),',
  },
  {
    label: 'loadNotificationCategoriesFallback',
    target:
      'a=r.sent,n="LOAD_NOTIFICATION_CATEGORIES",s.default.dispatch({actionType:n,data:a}),r.next=20;break;case 19:s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});case 20:',
    replacement:
      'a=r.sent,a&&a.categories&&a.categories.length||(a=_defCats),n="LOAD_NOTIFICATION_CATEGORIES",s.default.dispatch({actionType:n,data:a}),r.next=20;break;case 19:401===t.status?s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}}):s.default.dispatch({actionType:"LOAD_NOTIFICATION_CATEGORIES",data:_defCats});case 20:',
  },
  {
    label: 'loadNotificationSettingsLocalMerge',
    target:
      'a=r.sent,n="LOAD_NOTIFICATION_SETTINGS",s.default.dispatch({actionType:n,data:a}),r.next=20;break;case 19:s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});case 20:',
    replacement:
      'a=r.sent||{},n="LOAD_NOTIFICATION_SETTINGS",_as.getItem("localNotificationSettings").then(function(e){var t=e?JSON.parse(e):null;t&&"object"==typeof t&&(a.settings=babelHelpers.extends({},a.settings,t)),s.default.dispatch({actionType:n,data:a})},function(){s.default.dispatch({actionType:n,data:a})}),r.next=20;break;case 19:401===t.status?s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}}):_as.getItem("localNotificationSettings").then(function(e){var t=e?JSON.parse(e):{};s.default.dispatch({actionType:"LOAD_NOTIFICATION_SETTINGS",data:{settings:t||{}}})},function(){s.default.dispatch({actionType:"LOAD_NOTIFICATION_SETTINGS",data:{settings:{}}})});case 20:',
  },
  {
    label: 'loadInitialNotificationSettingsFallback',
    target:
      'if(!t.ok||!a.ok){o.next=26;break}return o.next=18,regeneratorRuntime.awrap(t.json());case 18:return n=o.sent,o.next=21,regeneratorRuntime.awrap(a.json());case 21:r=o.sent,c="LOAD_INITIAL_NOTIFICATION_SETTINGS",s.default.dispatch({actionType:c,data:{settings:n,categories:r}}),o.next=27;break;case 26:T||s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});',
    replacement:
      'if(!t.ok||!a.ok){o.next=26;break}return o.next=18,regeneratorRuntime.awrap(t.json());case 18:return n=o.sent||{},o.next=21,regeneratorRuntime.awrap(a.json());case 21:r=o.sent,r&&r.categories&&r.categories.length||(r=_defCats),c="LOAD_INITIAL_NOTIFICATION_SETTINGS",_as.getItem("localNotificationSettings").then(function(e){var t=e?JSON.parse(e):null;t&&"object"==typeof t&&(n.settings=babelHelpers.extends({},n.settings,t)),s.default.dispatch({actionType:c,data:{settings:n,categories:r}})},function(){s.default.dispatch({actionType:c,data:{settings:n,categories:r}})}),o.next=27;break;case 26:401===(t&&t.status)||401===(a&&a.status)?T||s.default.dispatch({actionType:"API_ERROR",data:{response:401===(t&&t.status)?t:a,message:null}}):_as.getItem("localNotificationSettings").then(function(e){var t=e?JSON.parse(e):{};s.default.dispatch({actionType:"LOAD_INITIAL_NOTIFICATION_SETTINGS",data:{settings:{settings:t||{}},categories:_defCats}})},function(){s.default.dispatch({actionType:"LOAD_INITIAL_NOTIFICATION_SETTINGS",data:{settings:{settings:{}},categories:_defCats}})});',
  },
  {
    label: 'setNotificationSettingsPersistLocal',
    target:
      't.ok?s.default.dispatch({actionType:"SET_NOTIFICATION_SETTINGS",data:{deviceToken:n,language:r,settings:a}}):c||s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}});',
    replacement:
      '(_as&&_as.setItem("localNotificationSettings",JSON.stringify(a||{})),t.ok||401!==t.status?s.default.dispatch({actionType:"SET_NOTIFICATION_SETTINGS",data:{deviceToken:n,language:r,settings:a}}):c||s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}}));',
  },
];

const MODULE_2147_SPECS: readonly ModuleReplacementSpec[] = [
  { label: 'onLoginError', target: ON_LOGIN_ERROR_TARGET, replacement: ON_LOGIN_ERROR_REPLACEMENT },
  {
    label: 'onNavigationStateChange',
    target: ON_NAV_STATE_TARGET,
    replacement: ON_NAV_STATE_REPLACEMENT,
  },
  {
    label: 'constructorState',
    target: CONSTRUCTOR_STATE_TARGET,
    replacement: CONSTRUCTOR_STATE_REPLACEMENT,
  },
];

const MODULE_527_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'perMissionModalRouteKey',
    target:
      '{key:"push",value:function(e,a){var t=arguments.length>2&&void 0!==arguments[2]?arguments[2]:{},n={key:(0,l.default)(a.screenName),view:a,props:t};p.default.dispatch({actionType:r.PUSH,target:e,route:n})}}',
    replacement:
      '{key:"push",value:function(e,a){var t=arguments.length>2&&void 0!==arguments[2]?arguments[2]:{},i=a&&"MissionCompleteModal"===a.screenName&&t&&t.mission?a.screenName+":"+(t.mission.team&&t.mission.team.id||"")+":"+(t.mission.name||""):a.screenName,n={key:(0,l.default)(i),view:a,props:t};p.default.dispatch({actionType:r.PUSH,target:e,route:n})}}',
  },
];

const MODULE_2182_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'mutationStateInit',
    target:
      'u=function(){function e(){var t=this;babelHelpers.classCallCheck(this,e),this.purchaseStrikeTeamWithMissionCurrency=function(e){return t.purchaseStrikeTeam(e,"MissionCurrency")}}',
    replacement:
      'u=function(){function e(){var t=this;babelHelpers.classCallCheck(this,e),this._mutSeq=0,this._loadFlight=null,this._loadFlightSeq=-1,this._loadFlightSid="",this._inFlightResolve={},this._resolvedMissions={},this._bumpMut=function(){return++t._mutSeq},this.purchaseStrikeTeamWithMissionCurrency=function(e){return t.purchaseStrikeTeam(e,"MissionCurrency")}}',
  },
  {
    label: 'setStrikeTeamNameFence',
    target:
      '{key:"setStrikeTeamNameById",value:function(e,t,a){var r;return regeneratorRuntime.async(function(n){for(;;)switch(n.prev=n.next){case 0:return r=void 0,n.prev=1,n.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsName)()',
    replacement:
      '{key:"setStrikeTeamNameById",value:function(e,t,a){var r;return regeneratorRuntime.async(function(n){for(;;)switch(n.prev=n.next){case 0:return this._bumpMut(),r=void 0,n.prev=1,n.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsName)()',
  },
  {
    label: 'purchaseStrikeTeamFence',
    target:
      '{key:"purchaseStrikeTeam",value:function(e,t){var a,r,n;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return a=void 0,u.prev=1,u.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsPurchase)()',
    replacement:
      '{key:"purchaseStrikeTeam",value:function(e,t){var a,r,n;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return this._bumpMut(),a=void 0,u.prev=1,u.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsPurchase)()',
  },
  {
    label: 'loadStrikeTeamsCoalesceAndStaleFence',
    target:
      '{key:"loadStrikeTeams",value:function(e){var t,a;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return t=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,i.GetStrikeTeams)().setOrbitSID(e).fetch());case 4:t=r.sent,r.next=11;break;case 7:return r.prev=7,r.t0=r.catch(1),s.default.dispatch({actionType:"CONNECTION_ERROR"}),r.abrupt("return");case 11:if(!t.ok){r.next=19;break}return r.next=14,regeneratorRuntime.awrap(t.json());case 14:a=r.sent,s.default.dispatch({actionType:"LOAD_STRIKE_TEAMS",data:a.teams.list}),s.default.dispatch({actionType:"LOAD_STRIKE_TEAMS_REWARDS",data:{limit:a.inventoryItemLimit,count:a.inventoryItemCount}}),s.default.dispatch({actionType:"LOAD_MAX_TEAM_CAP",data:a.teams.cap}),s.default.dispatch({actionType:"LOAD_NEXT_TEAM_PURCHASE_COST",data:a.nextPurchaseCosts});case 19:case"end":return r.stop()}},null,this,[[1,7]])}}',
    replacement:
      '{key:"loadStrikeTeams",value:function(e){var t,a,o=this;if(o._loadFlight&&o._loadFlightSeq===o._mutSeq&&o._loadFlightSid===e)return o._loadFlight;var c=o._mutSeq,p=regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return t=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,i.GetStrikeTeams)().setOrbitSID(e).fetch());case 4:t=r.sent,r.next=11;break;case 7:return r.prev=7,r.t0=r.catch(1),o._loadFlight===p&&(o._loadFlight=null),c===o._mutSeq&&s.default.dispatch({actionType:"CONNECTION_ERROR"}),r.abrupt("return");case 11:if(!t.ok){o._loadFlight===p&&(o._loadFlight=null),401===t.status&&(o._inFlightResolve={},o._resolvedMissions={},s.default.dispatch({actionType:"API_ERROR",data:{response:t,message:null}})),r.next=19;break}return r.next=14,regeneratorRuntime.awrap(t.json());case 14:if(o._loadFlight===p&&(o._loadFlight=null),a=r.sent,c!==o._mutSeq){o._loadFlight||o.loadStrikeTeams(e),r.next=19;break}var d=Date.now();Array.isArray(a&&a.teams&&a.teams.list)&&a.teams.list.forEach(function(e){if(e&&e.id){var t=o._resolvedMissions[e.id];t&&(!e.mission||d-t.ts>3e4||e.mission.name!==t.missionId?delete o._resolvedMissions[e.id]:delete e.mission)}}),s.default.dispatch({actionType:"LOAD_STRIKE_TEAMS",data:a.teams.list}),s.default.dispatch({actionType:"LOAD_STRIKE_TEAMS_REWARDS",data:{limit:a.inventoryItemLimit,count:a.inventoryItemCount}}),s.default.dispatch({actionType:"LOAD_MAX_TEAM_CAP",data:a.teams.cap}),s.default.dispatch({actionType:"LOAD_NEXT_TEAM_PURCHASE_COST",data:a.nextPurchaseCosts});case 19:case"end":return r.stop()}},null,this,[[1,7]]);return o._loadFlight=p,o._loadFlightSeq=c,o._loadFlightSid=e,p}}',
  },
  {
    label: 'equiptStrikeTeamFence',
    target:
      '{key:"equiptStrikeTeam",value:function(e,t,a){var r,n,u;return regeneratorRuntime.async(function(o){for(;;)switch(o.prev=o.next){case 0:return r=void 0,o.prev=1,o.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsToEquipmentName)()',
    replacement:
      '{key:"equiptStrikeTeam",value:function(e,t,a){var r,n,u;return regeneratorRuntime.async(function(o){for(;;)switch(o.prev=o.next){case 0:return this._bumpMut(),r=void 0,o.prev=1,o.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsToEquipmentName)()',
  },
  {
    label: 'retireStrikeTeamFence',
    target:
      '{key:"retireStrikeTeam",value:function(e,t){var a;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return a=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsRetire)()',
    replacement:
      '{key:"retireStrikeTeam",value:function(e,t){var a;return regeneratorRuntime.async(function(r){for(;;)switch(r.prev=r.next){case 0:return this._bumpMut(),delete this._resolvedMissions[e],delete this._inFlightResolve[e],a=void 0,r.prev=1,r.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsRetire)()',
  },
  {
    label: 'sendSquadOnMissionFence',
    target:
      '{key:"sendSquadOnMission",value:function(e,t,a,r){var n,c;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return n=void 0,u.prev=1,u.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsToMissionName)()',
    replacement:
      '{key:"sendSquadOnMission",value:function(e,t,a,r){var n,c;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return this._bumpMut(),e&&e.id&&delete this._resolvedMissions[e.id],n=void 0,u.prev=1,u.next=4,regeneratorRuntime.awrap((0,i.PostStrikeTeamsToMissionName)()',
  },
  {
    label: 'finishSquadsMissionDedupeAndErrors',
    target:
      '{key:"finishSquadsMission",value:function(e,t,a){var r,n,c;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:return r=void 0,u.prev=1,n=(0,i.PostStrikeTeamsResolve)().setOrbitSID(a).setTeamId(e),u.next=5,regeneratorRuntime.awrap(n.fetch());case 5:r=u.sent,u.next=12;break;case 8:return u.prev=8,u.t0=u.catch(1),s.default.dispatch({actionType:"API_ERROR",data:{message:u.t0.gameActive?"Error_game_concurrent":"Error_request_failed"}}),u.abrupt("return");case 12:if(!r.ok){u.next=20;break}return u.next=15,regeneratorRuntime.awrap(r.json());case 15:c=u.sent,s.default.dispatch({actionType:"FINISHED_SQUADS_MISSION",data:{squadId:e,missionId:t,summary:c}}),c.traitsAcquired&&c.traitsAcquired.length&&this.loadSuccessRate(a),u.next=21;break;case 20:409===r.status?s.default.dispatch({actionType:"MISSION_COLLECT_ERROR",data:{squadId:e,missionId:t}}):s.default.dispatch({actionType:"API_ERROR",data:{response:r,message:null}});case 21:case"end":return u.stop()}},null,this,[[1,8]])}}',
    replacement:
      '{key:"finishSquadsMission",value:function(e,t,a){var r,n,c,o=this;return regeneratorRuntime.async(function(u){for(;;)switch(u.prev=u.next){case 0:if(o._inFlightResolve[e]||o._resolvedMissions[e]&&o._resolvedMissions[e].missionId===t&&Date.now()-o._resolvedMissions[e].ts<3e4)return u.abrupt("return");return o._inFlightResolve[e]=!0,o._bumpMut(),r=void 0,u.prev=1,n=(0,i.PostStrikeTeamsResolve)().setOrbitSID(a).setTeamId(e),u.next=5,regeneratorRuntime.awrap(n.fetch());case 5:r=u.sent,u.next=12;break;case 8:return u.prev=8,u.t0=u.catch(1),delete o._inFlightResolve[e],s.default.dispatch({actionType:"API_ERROR",data:{message:u.t0.gameActive?"Error_game_concurrent":"Error_request_failed"}}),u.abrupt("return");case 12:if(!r.ok){u.next=20;break}return u.next=15,regeneratorRuntime.awrap(r.json());case 15:delete o._inFlightResolve[e],o._resolvedMissions[e]={missionId:t,ts:Date.now()},c=u.sent,s.default.dispatch({actionType:"FINISHED_SQUADS_MISSION",data:{squadId:e,missionId:t,summary:c}}),c.traitsAcquired&&c.traitsAcquired.length&&this.loadSuccessRate(a),u.next=21;break;case 20:delete o._inFlightResolve[e],401===r.status?(o._inFlightResolve={},o._resolvedMissions={},s.default.dispatch({actionType:"API_ERROR",data:{response:r,message:null}})):409===r.status?r.json().then(function(a){var n=a&&a.reason?String(a.reason):null;s.default.dispatch({actionType:"MISSION_COLLECT_ERROR",data:{response:r,squadId:e,missionId:t,message:n,plainText:!!n}})},function(){s.default.dispatch({actionType:"MISSION_COLLECT_ERROR",data:{response:r,squadId:e,missionId:t}})}):r.json().then(function(e){var t=e&&e.reason?String(e.reason):null;s.default.dispatch({actionType:"API_ERROR",data:{response:r,message:t,plainText:!!t}})},function(){s.default.dispatch({actionType:"API_ERROR",data:{response:r,message:null}})});case 21:case"end":return u.stop()}},null,this,[[1,8]])}}',
  },
  {
    label: 'viewedMissionResultSquadId',
    target:
      '{key:"viewedMissionResult",value:function(e){s.default.dispatch({actionType:"VIEWED_MISSION_RESULT",data:{missionId:e}})}}',
    replacement:
      '{key:"viewedMissionResult",value:function(e,t){s.default.dispatch({actionType:"VIEWED_MISSION_RESULT",data:{missionId:e,squadId:t}})}}',
  },
  {
    label: 'clearStrikeTeamStoreResetFence',
    target:
      '{key:"clearStrikeTeamStore",value:function(){return regeneratorRuntime.async(function(e){for(;;)switch(e.prev=e.next){case 0:s.default.dispatch({actionType:"CLEAR_STRIKE_TEAM_STORE"});case 1:case"end":return e.stop()}},null,this)}}',
    replacement:
      '{key:"clearStrikeTeamStore",value:function(){return regeneratorRuntime.async(function(e){for(;;)switch(e.prev=e.next){case 0:this._bumpMut(),this._loadFlight=null,this._inFlightResolve={},this._resolvedMissions={},s.default.dispatch({actionType:"CLEAR_STRIKE_TEAM_STORE"});case 1:case"end":return e.stop()}},null,this)}}',
  },
];

const MODULE_2225_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'safeUpdateStrikeTeamOnResolve',
    target:
      'function u(e){var t=y.findIndex(function(t){return t.id===e.team.id}),n=y.find(function(t){return t.id===e.team.id});e.team.liveMission=n.liveMission,y[t]=e.team}',
    replacement:
      'function u(e){var t=y.findIndex(function(t){return t.id===e.team.id}),n=y.find(function(t){return t.id===e.team.id});n&&(e.team.liveMission=n.liveMission),-1!==t&&(y[t]=e.team)}',
  },
  {
    label: 'squadScopedViewedMissionResult',
    target:
      'function E(e){var t=x.find(function(t){return t.id===e});if(t){delete y.find(function(e){return e.id===t.team.id}).mission,x.splice(x.indexOf(t),1)}}',
    replacement:
      'function E(e,n){var t=x.find(function(t){return t.id===e&&(!n||t.team&&t.team.id===n)});if(t){var a=y.find(function(e){return e.id===t.team.id});a&&delete a.mission,x.splice(x.indexOf(t),1)}}',
  },
  {
    label: 'squadScopedGetMissionResults',
    target:
      '{key:"getMissionResults",value:function(e){return I.default.cloneDeep(x.find(function(t){return t.id===e}))}}',
    replacement:
      '{key:"getMissionResults",value:function(e,n){return I.default.cloneDeep(x.find(function(t){return t.id===e&&(!n||t.team&&t.team.id===n)}))}}',
  },
  {
    label: 'dispatchViewedMissionResultSquadId',
    target: 'case"VIEWED_MISSION_RESULT":E(e.data.missionId),P.emitChange();break;',
    replacement: 'case"VIEWED_MISSION_RESULT":E(e.data.missionId,e.data.squadId),P.emitChange();break;',
  },
];

const MODULE_2226_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'endingInOffset',
    target: 'a=(0,s.default)().add(n,"ms").unix(),t=(0,s.default)(e).add(5,"s").unix()',
    replacement: 'a=(0,s.default)().subtract(n,"ms").unix(),t=(0,s.default)(e).add(5,"s").unix()',
  },
  {
    label: 'endingInUnixOffset',
    target: 'a=(0,s.default)().add(n,"ms").unix(),t=(0,s.default)(e,"X").add(5,"s").unix()',
    replacement:
      'a=(0,s.default)().subtract(n,"ms").unix(),t=(0,s.default)(e,"X").add(5,"s").unix()',
  },
];

const MODULE_2302_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'consumeInventoryItemErrors',
    target: 'case 18:s.default.dispatch({actionType:"API_ERROR",data:{message:null}});case 19:',
    replacement:
      'case 18:401===a.status?s.default.dispatch({actionType:"API_ERROR",data:{response:a,message:null}}):a.json().then(function(e){var t=e&&e.reason?String(e.reason):null;s.default.dispatch({actionType:"API_ERROR",data:{response:a,message:t,plainText:!!t}})},function(){s.default.dispatch({actionType:"API_ERROR",data:{response:a,message:null}})});case 19:',
  },
];

const MODULE_2466_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'strikeTeamAppStateRefresh',
    target:
      'a.onChange=a.initialize,a.state={openModal:!1,loading:!0,inBackground:!1},a}return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentDidMount",value:function(){_.default.addChangeListener(this.onChange),v.default.addChangeListener(this.onChange),k.default.addChangeListener(this.onChange),O.default.addChangeListener(this.onChange),T.default.addChangeListener(this.onTabSelect,"JUMPTO_TAB"),this.initializeData(),this.initialize()}},{key:"componentWillUnmount",value:function(){_.default.removeChangeListener(this.onChange),v.default.removeChangeListener(this.onChange),k.default.removeChangeListener(this.onChange),O.default.removeChangeListener(this.onChange),T.default.removeChangeListener(this.onTabSelect,"JUMPTO_TAB")}}',
    replacement:
      'a.onChange=a.initialize,a.handleAppState=function(e){var t=f.default.getOrbitToken();"active"===e&&T.default.getActiveRouteKey()===C.TARGETS.STRIKETEAMS&&t&&t.sessionId&&a.initializeData()},a.state={openModal:!1,loading:!0,inBackground:!1},a}return babelHelpers.inherits(t,e),babelHelpers.createClass(t,[{key:"componentDidMount",value:function(){r.AppState.addEventListener("change",this.handleAppState),_.default.addChangeListener(this.onChange),v.default.addChangeListener(this.onChange),k.default.addChangeListener(this.onChange),O.default.addChangeListener(this.onChange),T.default.addChangeListener(this.onTabSelect,"JUMPTO_TAB"),this.initializeData(),this.initialize()}},{key:"componentWillUnmount",value:function(){r.AppState.removeEventListener("change",this.handleAppState),_.default.removeChangeListener(this.onChange),v.default.removeChangeListener(this.onChange),k.default.removeChangeListener(this.onChange),O.default.removeChangeListener(this.onChange),T.default.removeChangeListener(this.onTabSelect,"JUMPTO_TAB")}}',
  },
];

const MODULE_2467_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'multiTeamActiveMissionIsolation',
    target:
      'e.forEach(function(e){var i=t.find(function(t){return t.name===e.mission.name});i?(i.isActive=!0,i.team=e):(e.mission.liveMission.isActive=!0,e.mission.liveMission.team=e,t.push(e.mission.liveMission))})',
    replacement:
      'e.forEach(function(e){var i=t.find(function(t){return t.name===e.mission.name&&!t.isActive});i?(i.isActive=!0,i.team=e):e.mission.liveMission&&(e.mission.liveMission.isActive=!0,e.mission.liveMission.team=e,t.push(e.mission.liveMission))})',
  },
  {
    label: 'perTeamMissionCardKey',
    target:
      's.map(function(e,t){return a.default.createElement(U.default,{mission:e,index:t,key:e.name,onPress:function(){v.default.push(p.TARGETS.STRIKETEAMS,x.default,{missionId:e.name})},onPressSend:function(){v.default.push(p.TARGETS.PARENT,k.default,{missionId:e.name})},onPressComplete:function(){v.default.push(p.TARGETS.PARENT,D.default,{mission:e,shouldResolve:!0})}})})',
    replacement:
      's.map(function(e,t){return a.default.createElement(U.default,{mission:e,index:t,key:e.team&&e.team.id?e.name+":"+e.team.id:e.name,onPress:function(){v.default.push(p.TARGETS.STRIKETEAMS,x.default,{missionId:e.name})},onPressSend:function(){v.default.push(p.TARGETS.PARENT,k.default,{missionId:e.name})},onPressComplete:function(){v.default.push(p.TARGETS.PARENT,D.default,{mission:e,shouldResolve:!0})}})})',
  },
];

const MODULE_2469_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'constructorSquadScopedResult',
    target:
      'var i=e.result||A.default.getMissionResults(e.mission.name),l=!!i,n=!l&&e.shouldResolve;',
    replacement:
      'var i=e.result||A.default.getMissionResults(e.mission.name,e.mission&&e.mission.team&&e.mission.team.id),l=!!i,n=!l&&e.shouldResolve;',
  },
  {
    label: 'shouldResolveResultTypoAndBackCleanup',
    target:
      'this.componentDidMount=function(){C.default.addChangeListener(e.onMissionResolveError),A.default.addChangeListener(e.onMissionResolved,"finished_st_mission"),e.props.shouldResolve&&!e.state.results&&e.resolveMission()},this.componentWillUnmount=function(){C.default.removeChangeListener(e.onMissionResolveError),A.default.removeChangeListener(e.onMissionResolved,"finished_st_mission")},this.resolveMission=function(){e.setState({resolving:!0},function(){var t=e.props.mission,a=m.default.getOrbitToken().sessionId;_.default.checkGameConcurrency(a,(0,s.convertToOrbitPlatform)(m.default.getActivePersonaPlatform())),G.default.finishSquadsMission(t.team.id,t.name,a)})},this.onMissionResolveError=function(){e.animation=S.hideNoAnimation},this.onMissionResolved=function(){var t=e.props.mission,a=A.default.getMissionResults(t.name);a&&e.setState({result:a,resolved:!0,resolving:!1})},this.onResolveFail=function(){e.setState({resolving:!1})},this.acceptResults=function(){var t=e.state.result;if(t){var a=m.default.getOrbitToken().sessionId;_.default.checkGameConcurrency(a,(0,s.convertToOrbitPlatform)(m.default.getActivePersonaPlatform())),G.default.viewedMissionResult(t.id),e.addCurrencies(),e.addRewards()}e.closeModal()}',
    replacement:
      'e._finalizeResult=function(){var t=e.state.result;if(t&&!e._accepted){e._accepted=!0;var a=m.default.getOrbitToken().sessionId;_.default.checkGameConcurrency(a,(0,s.convertToOrbitPlatform)(m.default.getActivePersonaPlatform())),G.default.viewedMissionResult(t.id,t.team&&t.team.id||e.props.mission&&e.props.mission.team&&e.props.mission.team.id),e.addCurrencies(),e.addRewards()}},this.componentDidMount=function(){C.default.addChangeListener(e.onMissionResolveError),A.default.addChangeListener(e.onMissionResolved,"finished_st_mission"),e.props.shouldResolve&&!e.state.result&&e.resolveMission()},this.componentWillUnmount=function(){C.default.removeChangeListener(e.onMissionResolveError),A.default.removeChangeListener(e.onMissionResolved,"finished_st_mission"),e._finalizeResult()},this.resolveMission=function(){e._resolvingFlight||e.state.resolved||(e._resolvingFlight=!0,e.setState({resolving:!0},function(){var t=e.props.mission,a=m.default.getOrbitToken().sessionId,i=function(){G.default.finishSquadsMission(t.team.id,t.name,a)};Promise.resolve(_.default.checkGameConcurrency(a,(0,s.convertToOrbitPlatform)(m.default.getActivePersonaPlatform()))).then(i,i)}))},this.onMissionResolveError=function(){e._resolvingFlight=!1,e.animation=S.hideNoAnimation},this.onMissionResolved=function(){var t=e.props.mission,a=A.default.getMissionResults(t.name,t.team&&t.team.id);a&&(e._resolvingFlight=!1,e.setState({result:a,resolved:!0,resolving:!1}))},this.onResolveFail=function(){e._resolvingFlight=!1,e.setState({resolving:!1})},this.acceptResults=function(){e._finalizeResult(),e.closeModal()}',
  },
];

const MODULE_2159_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'onboardingSaveAcceptedFlag',
    target:
      'a.dismissOnboarding=function(){var e=arguments.length>0&&void 0!==arguments[0]&&arguments[0];try{n.AsyncStorage.setItem("hasPromptedForNotifications",JSON.stringify({seen:!0}))}catch(e){}var a=u.default.getCustomSettings(),l=a.settings;l.seenOnboarding=!0,c.default.setCustomSettings(x.default.getOrbitToken().sessionId,l),e&&o.default.requestPermissions()',
    replacement:
      'a.dismissOnboarding=function(){var e=arguments.length>0&&void 0!==arguments[0]&&arguments[0];try{n.AsyncStorage.setItem("hasPromptedForNotifications",JSON.stringify({seen:!0,accepted:e}))}catch(e){}c.default.setNotificationPromptedStatus(!0),c.default.setNotificationAcceptedStatus(e);var a=u.default.getCustomSettings(),l=a.settings;l.seenOnboarding=!0,c.default.setCustomSettings(x.default.getOrbitToken().sessionId,l),e&&o.default.requestPermissions()',
  },
];

const MODULE_45_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'styleSheetRegistryUpdateInPlace',
    target: '{key:"register",value:function(e){var n=++i;return l[n]=e,n}},',
    replacement:
      '{key:"register",value:function(e){var n=++i;return l[n]=e,n}},{key:"update",value:function(n,e){l[n]=e}},',
  },
];

const MODULE_72_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'styleSheetRequireDimensions',
    target: 'var i=t(73),s=t(45),l=t(86),a=t(102),n=t(47),',
    replacement: 'var i=t(73),s=t(45),l=t(86),a=t(102),n=t(47),d=t(74),',
  },
  {
    label: 'styleSheetCreateDynamic',
    target:
      'create:function(e){var t={};for(var r in e)a.validateStyle(r,e),t[r]=s.register(e[r]);return t}}},72);',
    replacement:
      'create:function(e){var t={};for(var r in e)a.validateStyle(r,e),t[r]=s.register(e[r]);return t},createDynamic:function(f){var e=f(),t={};for(var r in e)a.validateStyle(r,e),t[r]=s.register(e[r]);return d._onDim(function(){var n=f();for(var o in n)o in t?s.update(t[o],n[o]):t[o]=s.register(n[o])}),t}}},72);',
  },
];

const MODULE_74_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'dimensionsOnDimCallbacks',
    target:
      'o.set(t.Dimensions),n.addListener("didUpdateDimensions",function(e){o.set(e)}),i.exports=o},74);',
    replacement:
      'o._cbs=[],o._onDim=function(f){return o._cbs.push(f),f},o.set(t.Dimensions),n.addListener("didUpdateDimensions",function(e){o.set(e);for(var r=0;r<o._cbs.length;r++)try{o._cbs[r](c)}catch(t){}}),i.exports=o},74);',
  },
];

const MODULE_420_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'noopRetiredGoogleAnalyticsNativeBridge',
    target:
      'var i=g(39),l=i.NativeModules.GoogleTagManagerBridge,d=i.NativeModules.GoogleAnalyticsBridge;a.GoogleTagManagerBridge=l,a.GoogleAnalyticsBridge=d',
    replacement:
      'var _noop=function(){},_pFalse=function(){return Promise.resolve(!1)},l={openContainerWithId:_pFalse,booleanForKey:_pFalse,stringForKey:function(){return Promise.resolve("")},doubleForKey:function(){return Promise.resolve(0)},pushDataLayerEvent:_pFalse},d={nativeTrackerId:null,setOptOut:_noop,setDispatchInterval:_noop,setDryRun:_noop,trackScreenView:_noop,trackCampaignFromUrl:_noop,trackEvent:_noop,trackScreenViewWithCustomDimensionValues:_noop,trackEventWithCustomDimensionValues:_noop,trackEventWithCustomDimensionAndMetricValues:_noop,trackTiming:_noop,trackPurchaseEvent:_noop,trackMultiProductsPurchaseEvent:_noop,trackMultiProductsPurchaseEventWithCustomDimensionValues:_noop,trackException:_noop,setUser:_noop,setClient:_noop,allowIDFA:_noop,trackSocialInteraction:_noop,setTrackUncaughtExceptions:_noop,setAppName:_noop,setAppVersion:_noop,setAnonymizeIp:_noop,setSamplingRate:_noop,setCurrency:_noop,createNewSession:_noop};a.GoogleTagManagerBridge=l,a.GoogleAnalyticsBridge=d',
  },
];

const MODULE_2160_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'constrainedImageRecomputeOnPropsChange',
    target:
      '[{key:"componentDidMount",value:function(){this._mounted=!0}},{key:"componentWillUnmount",value:function(){this._mounted=!1}},',
    replacement:
      '[{key:"componentDidMount",value:function(){this._mounted=!0}},{key:"componentWillReceiveProps",value:function(e){if(e.constraint!==this.props.constraint||e.source!==this.props.source){var t=this,r=e.source,i=e.direction,o=e.constraint,n=(0,c.default)(r);if(n&&n.__packager_asset){var l=o,p=o;i===u?l=n.width*o/n.height:p=n.height*o/n.width,this.setState({loading:!1,calcWidth:l,calcHeight:p})}else r&&r.uri&&a.Image.getSize(r.uri,function(e,r){var a=o,n=o;i===u?a=e*o/r:n=r*o/e,t._mounted&&t.setState({loading:!1,calcWidth:a,calcHeight:n})},function(){t._mounted&&t.setState({loading:!1,error:!0,calcWidth:o,calcHeight:o})})}}},{key:"componentWillUnmount",value:function(){this._mounted=!1}},',
  },
];

const MODULE_2184_SPECS: readonly ModuleReplacementSpec[] = [
  {
    label: 'listenDeviceTokenSettings',
    target:
      '{key:"componentDidMount",value:function(){y.default.addChangeListener(this.onSettingsChange,"notification_change"),y.default.addChangeListener(this.onSettingsChange,"notification_categories"),this.initializeData(),this.onSettingsChange()}},{key:"componentWillUnmount",value:function(){y.default.removeChangeListener(this.onSettingsChange,"notification_change"),y.default.removeChangeListener(this.onSettingsChange,"notification_categories")}}',
    replacement:
      '{key:"componentDidMount",value:function(){y.default.addChangeListener(this.onSettingsChange,"notification_change"),y.default.addChangeListener(this.onSettingsChange,"notification_categories"),y.default.addChangeListener(this.onSettingsChange,"devicetoken_settings"),this.initializeData(),this.onSettingsChange()}},{key:"componentWillUnmount",value:function(){y.default.removeChangeListener(this.onSettingsChange,"notification_change"),y.default.removeChangeListener(this.onSettingsChange,"notification_categories"),y.default.removeChangeListener(this.onSettingsChange,"devicetoken_settings")}}',
  },
];

const MODULE_PATCH_SPECS: readonly ModulePatchSpec[] = [
  { moduleId: 0, moduleName: 'App', replacements: MODULE_0_SPECS },
  { moduleId: 45, moduleName: 'StyleSheetRegistry', replacements: MODULE_45_SPECS },
  { moduleId: 72, moduleName: 'StyleSheet', replacements: MODULE_72_SPECS },
  { moduleId: 74, moduleName: 'Dimensions', replacements: MODULE_74_SPECS },
  { moduleId: 420, moduleName: 'GoogleAnalyticsBridge', replacements: MODULE_420_SPECS },
  { moduleId: 527, moduleName: 'NavigationActions', replacements: MODULE_527_SPECS },
  { moduleId: 2135, moduleName: 'SettingsActions', replacements: MODULE_2135_SPECS },
  { moduleId: 2147, moduleName: 'LoginScreen', replacements: MODULE_2147_SPECS },
  { moduleId: 2159, moduleName: 'Onboarding', replacements: MODULE_2159_SPECS },
  { moduleId: 2160, moduleName: 'ConstrainedImage', replacements: MODULE_2160_SPECS },
  { moduleId: 2182, moduleName: 'StrikeTeamActions', replacements: MODULE_2182_SPECS },
  { moduleId: 2184, moduleName: 'NotificationSettings', replacements: MODULE_2184_SPECS },
  { moduleId: 2225, moduleName: 'StrikeTeamStore', replacements: MODULE_2225_SPECS },
  { moduleId: 2226, moduleName: 'StrikeTeamTimer', replacements: MODULE_2226_SPECS },
  { moduleId: 2302, moduleName: 'InventoryActions', replacements: MODULE_2302_SPECS },
  { moduleId: 2466, moduleName: 'StrikeTeam', replacements: MODULE_2466_SPECS },
  { moduleId: 2467, moduleName: 'MissionsTab', replacements: MODULE_2467_SPECS },
  { moduleId: 2469, moduleName: 'MissionCompleteModal', replacements: MODULE_2469_SPECS },
];

function replaceExact(
  src: string,
  moduleId: number,
  label: string,
  target: string,
  replacement: string,
): string {
  const idx = src.indexOf(target);
  if (idx === -1) {
    throw new Error(`patchModule${moduleId}: could not find target for ${label}`);
  }
  if (src.indexOf(target, idx + 1) !== -1) {
    throw new Error(`patchModule${moduleId}: ambiguous target for ${label}`);
  }
  return src.slice(0, idx) + replacement + src.slice(idx + target.length);
}

function applyModuleSpecs(
  line: string,
  moduleId: number,
  specs: readonly ModuleReplacementSpec[],
): string {
  let out = line;
  for (const spec of specs) {
    out = replaceExact(out, moduleId, spec.label, spec.target, spec.replacement);
  }
  return out;
}

/**
 * Patch App root (Module 0) to keep scheduled alarms on resume, heal missing onboarding
 * notification consent flags, jump to Strike Teams on notification tap, and schedule local
 * Strike Team mission completion alarms.
 */
export function patchModule0(line: string): string {
  return applyModuleSpecs(line, 0, MODULE_0_SPECS);
}

/**
 * Patch GoogleAnalyticsBridge (Module 420) so retired 2017 Universal Analytics calls
 * stay no-ops in JS instead of triggering pre-API-34 GMS PendingIntent/registerReceiver crashes.
 */
export function patchModule420(line: string): string {
  return applyModuleSpecs(line, 420, MODULE_420_SPECS);
}

/**
 * Patch NavigationActions (Module 527) to scope MissionCompleteModal route keys by squad and
 * mission so back-to-back debriefs do not collide with Transitioner's 300ms exit animation.
 */
export function patchModule527(line: string): string {
  return applyModuleSpecs(line, 527, MODULE_527_SPECS);
}

/**
 * Patch SettingsActions (Module 2135) to persist notification toggles locally and
 * degrade gracefully if Orbit server-side GCM token registration fails.
 */
export function patchModule2135(line: string): string {
  return applyModuleSpecs(line, 2135, MODULE_2135_SPECS);
}

/**
 * Patch React Native LoginScreen (Module 2147) for clean 2-stage EA Help SSO
 * -> stock ME4-MOBILE-COMPANION code exchange while keeping stock UI and headers.
 */
export function patchModule2147(line: string): string {
  return applyModuleSpecs(line, 2147, MODULE_2147_SPECS);
}

/**
 * Patch Onboarding (Module 2159) so accepting notifications persists accepted:true.
 */
export function patchModule2159(line: string): string {
  return applyModuleSpecs(line, 2159, MODULE_2159_SPECS);
}

/**
 * Patch NotificationSettings (Module 2184) to refresh when device token registration completes.
 */
export function patchModule2184(line: string): string {
  return applyModuleSpecs(line, 2184, MODULE_2184_SPECS);
}

/**
 * Patch StrikeTeamActions (Module 2182) to coalesce concurrent loads, fence stale pre-mutation
 * GET /striketeams responses, deduplicate finishSquadsMission, and propagate 401/409 errors.
 */
export function patchModule2182(line: string): string {
  return applyModuleSpecs(line, 2182, MODULE_2182_SPECS);
}

/**
 * Patch StrikeTeamStore (Module 2225) to scope mission results and viewed cleanup by squadId.
 */
export function patchModule2225(line: string): string {
  return applyModuleSpecs(line, 2225, MODULE_2225_SPECS);
}

/**
 * Patch StrikeTeamTimer (Module 2226) to subtract rather than add Orbit clock skew.
 */
export function patchModule2226(line: string): string {
  return applyModuleSpecs(line, 2226, MODULE_2226_SPECS);
}

/**
 * Patch InventoryActions (Module 2302) so reward consumption propagates HTTP 401
 * session expiration and surfaces server error reasons cleanly.
 */
export function patchModule2302(line: string): string {
  return applyModuleSpecs(line, 2302, MODULE_2302_SPECS);
}

/**
 * Patch StrikeTeam screen (Module 2466) to refresh stale strike data on AppState resume
 * only when the Strike Teams tab is active.
 */
export function patchModule2466(line: string): string {
  return applyModuleSpecs(line, 2466, MODULE_2466_SPECS);
}

/**
 * Patch MissionsTab (Module 2467) to isolate multiple Strike Teams running the same mission
 * and key cards by mission + squadId.
 */
export function patchModule2467(line: string): string {
  return applyModuleSpecs(line, 2467, MODULE_2467_SPECS);
}

/**
 * Patch MissionCompleteModal (Module 2469) to fix the state typo, scope results by squadId,
 * guard concurrent resolves, and finalize results on Android Back unmount.
 */
export function patchModule2469(line: string): string {
  return applyModuleSpecs(line, 2469, MODULE_2469_SPECS);
}

/** Validate that all target modules and anchors exist uniquely in the JS bundle. */
export function validateBundleTargets(bundleText: string): { valid: boolean; reason?: string } {
  const lines = bundleText.split('\n');
  for (const spec of MODULE_PATCH_SPECS) {
    const suffix = `,${spec.moduleId});`;
    const line = lines.find((l) => l.endsWith(suffix));
    if (!line) {
      return {
        valid: false,
        reason: `Could not locate React Native Module ${spec.moduleId} (${spec.moduleName}).`,
      };
    }
    for (const rep of spec.replacements) {
      const idx = line.indexOf(rep.target);
      if (idx === -1) {
        return { valid: false, reason: `Module ${spec.moduleId} mismatch at ${rep.label}.` };
      }
      if (line.indexOf(rep.target, idx + 1) !== -1) {
        return {
          valid: false,
          reason: `Module ${spec.moduleId} ambiguous target at ${rep.label}.`,
        };
      }
    }
  }
  return { valid: true };
}

function findBalancedParenEnd(src: string, openParenIdx: number): number {
  let depth = 0;
  let inStr: string | null = null;
  let escaped = false;
  for (let i = openParenIdx; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inStr) {
        inStr = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = ch;
      continue;
    }
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Make top-level `Dimensions.get("window")` width/height bindings and `StyleSheet.create(...)`
 * calls reactive on `"didUpdateDimensions"` so live tablet rotation rebuilds layout widths
 * without reloading the JS runtime or losing the active EA session.
 */
export function patchModuleDynamicDimensions(
  line: string,
  moduleId: number,
): { line: string; patched: boolean } {
  if (moduleId > 0 && moduleId < 500) {
    return { line, patched: false };
  }
  const dimMatch = line.match(/([A-Za-z0-9_$]+)=([A-Za-z0-9_$]+)\.Dimensions\.get\(["']window["']\)/);
  if (!dimMatch || dimMatch.index === undefined) {
    return { line, patched: false };
  }

  const startIdx = dimMatch.index;
  const dimVar = dimMatch[1];
  const rnVar = dimMatch[2];
  const afterDim = line.slice(startIdx);

  const directHeightPrefix = `${dimVar}=${rnVar}.Dimensions.get("window").height`;
  if (afterDim.startsWith(directHeightPrefix)) {
    const replacement = `${dimVar}=${rnVar}.Dimensions._onDim(function(){return ${dimVar}=${rnVar}.Dimensions.get("window").height})()`;
    return {
      line: line.slice(0, startIdx) + replacement + line.slice(startIdx + directHeightPrefix.length),
      patched: true,
    };
  }

  const ssToken = '.StyleSheet.create(';
  const ssRelIdx = afterDim.indexOf(ssToken);
  if (ssRelIdx === -1) {
    const pairRe = new RegExp(
      `^(${dimVar.replace(/\$/g, '\\$')}=${rnVar.replace(/\$/g, '\\$')}\\.Dimensions\\.get\\(["']window["']\\),([A-Za-z0-9_$]+)=${dimVar.replace(/\$/g, '\\$')}\\.height)`,
    );
    const pairMatch = afterDim.match(pairRe);
    if (!pairMatch) {
      throw new Error(`patchModuleDynamicDimensions: unexpected pattern in Module ${moduleId}`);
    }
    const fullTarget = pairMatch[1];
    const hVar = pairMatch[2];
    const replacement = `${dimVar},${hVar}=${rnVar}.Dimensions._onDim(function(){return ${dimVar}=${rnVar}.Dimensions.get("window"),${hVar}=${dimVar}.height})()`;
    return {
      line: line.slice(0, startIdx) + replacement + line.slice(startIdx + fullTarget.length),
      patched: true,
    };
  }

  const beforeSs = afterDim.slice(0, ssRelIdx);
  const lastComma = beforeSs.lastIndexOf(',');
  if (lastComma === -1) {
    throw new Error(`patchModuleDynamicDimensions: missing declarator separator in Module ${moduleId}`);
  }
  const styleAssignPrefix = beforeSs.slice(lastComma + 1);
  const [styleVar, ssRnVar] = styleAssignPrefix.split('=');
  if (!styleVar || ssRnVar !== rnVar) {
    throw new Error(
      `patchModuleDynamicDimensions: mismatched StyleSheet receiver in Module ${moduleId}`,
    );
  }

  const assignChain = beforeSs.slice(0, lastComma);
  const varNames = assignChain.split(',').map((part) => {
    const eq = part.indexOf('=');
    if (eq === -1) {
      throw new Error(`patchModuleDynamicDimensions: invalid declarator "${part}" in Module ${moduleId}`);
    }
    return part.slice(0, eq);
  });

  const openParenIdx = startIdx + ssRelIdx + ssToken.length - 1;
  const closeParenIdx = findBalancedParenEnd(line, openParenIdx);
  if (closeParenIdx === -1) {
    throw new Error(`patchModuleDynamicDimensions: unbalanced StyleSheet.create in Module ${moduleId}`);
  }

  const styleArgExpr = line.slice(openParenIdx + 1, closeParenIdx);
  const replacement = `${varNames.join(',')},${styleVar}=${rnVar}.StyleSheet.createDynamic(function(){return ${assignChain},(${styleArgExpr})})`;

  return {
    line: line.slice(0, startIdx) + replacement + line.slice(closeParenIdx + 1),
    patched: true,
  };
}

/** Validate target modules in the bundle (delegates to full bundle validation). */
export function validateModule2147Targets(bundleText: string): { valid: boolean; reason?: string } {
  return validateBundleTargets(bundleText);
}

/** Apply all JS bundle patches across target React Native modules. */
export function patchIndexAndroidBundle(origBundleBytes: Uint8Array): Uint8Array {
  const bundleText = UTF8_DECODER.decode(origBundleBytes);
  const lines = bundleText.split('\n');
  const lineIndexBySuffix = new Map<string, number>();
  const wantedSuffixes = new Set(MODULE_PATCH_SPECS.map((s) => `,${s.moduleId});`));

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const suffix of wantedSuffixes) {
      if (line.endsWith(suffix)) {
        lineIndexBySuffix.set(suffix, i);
      }
    }
  }

  for (const spec of MODULE_PATCH_SPECS) {
    const idx = lineIndexBySuffix.get(`,${spec.moduleId});`);
    if (idx === undefined) {
      throw new Error(
        `patchIndexAndroidBundle: could not find Module ${spec.moduleId} (${spec.moduleName}) in bundle`,
      );
    }
    lines[idx] = applyModuleSpecs(lines[idx], spec.moduleId, spec.replacements);
  }

  let dynamicDimModules = 0;
  for (let i = 0; i < lines.length; i++) {
    const modMatch = lines[i].match(/\},(\d+)\);$/);
    if (!modMatch) continue;
    const res = patchModuleDynamicDimensions(lines[i], Number(modMatch[1]));
    if (res.patched) {
      lines[i] = res.line;
      dynamicDimModules++;
    }
  }
  if (dynamicDimModules < 50) {
    throw new Error(
      `patchIndexAndroidBundle: expected >=50 dynamic Dimensions modules, patched ${dynamicDimModules}`,
    );
  }

  return UTF8_ENCODER.encode(lines.join('\n'));
}
