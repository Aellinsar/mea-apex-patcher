.class public Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;
.super Landroid/app/IntentService;
.source "RNPushNotificationRegistrationService.java"


# static fields
.field private static final TAG:Ljava/lang/String; = "RNPushNotification"


# direct methods
.method public constructor <init>()V
    .registers 2

    .prologue
    .line 14
    const-string/jumbo v0, "RNPushNotification"

    invoke-direct {p0, v0}, Landroid/app/IntentService;-><init>(Ljava/lang/String;)V

    .line 15
    return-void
.end method

.method private getOrCreateFallbackToken()Ljava/lang/String;
    .registers 5

    const-string/jumbo v0, "rn_push_notification_meta"

    const/4 v1, 0x0

    invoke-virtual {p0, v0, v1}, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;

    move-result-object v0

    const-string/jumbo v1, "fallback_device_token"

    const/4 v2, 0x0

    invoke-interface {v0, v1, v2}, Landroid/content/SharedPreferences;->getString(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    if-eqz v2, :create_new

    invoke-virtual {v2}, Ljava/lang/String;->length()I

    move-result v3

    if-lez v3, :create_new

    return-object v2

    :create_new
    new-instance v2, Ljava/lang/StringBuilder;

    invoke-direct {v2}, Ljava/lang/StringBuilder;-><init>()V

    const-string/jumbo v3, "local-"

    invoke-virtual {v2, v3}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-result-object v2

    invoke-static {}, Ljava/util/UUID;->randomUUID()Ljava/util/UUID;

    move-result-object v3

    invoke-virtual {v3}, Ljava/util/UUID;->toString()Ljava/lang/String;

    move-result-object v3

    invoke-virtual {v2, v3}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-result-object v2

    invoke-virtual {v2}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v2

    invoke-interface {v0}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;

    move-result-object v0

    invoke-interface {v0, v1, v2}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;

    move-result-object v0

    invoke-interface {v0}, Landroid/content/SharedPreferences$Editor;->apply()V

    return-object v2
.end method

.method private sendRegistrationToken(Ljava/lang/String;)V
    .registers 5
    .param p1, "token"    # Ljava/lang/String;

    .prologue
    .line 32
    new-instance v0, Landroid/content/Intent;

    new-instance v1, Ljava/lang/StringBuilder;

    invoke-direct {v1}, Ljava/lang/StringBuilder;-><init>()V

    invoke-virtual {p0}, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;->getPackageName()Ljava/lang/String;

    move-result-object v2

    invoke-virtual {v1, v2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-result-object v1

    const-string/jumbo v2, ".RNPushNotificationRegisteredToken"

    invoke-virtual {v1, v2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-result-object v1

    invoke-virtual {v1}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-direct {v0, v1}, Landroid/content/Intent;-><init>(Ljava/lang/String;)V

    .line 33
    .local v0, "intent":Landroid/content/Intent;
    invoke-virtual {p0}, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;->getPackageName()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v0, v1}, Landroid/content/Intent;->setPackage(Ljava/lang/String;)Landroid/content/Intent;

    const-string/jumbo v1, "token"

    invoke-virtual {v0, v1, p1}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;

    .line 34
    invoke-virtual {p0, v0}, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;->sendBroadcast(Landroid/content/Intent;)V

    .line 35
    return-void
.end method


# virtual methods
.method protected onHandleIntent(Landroid/content/Intent;)V
    .registers 8
    .param p1, "intent"    # Landroid/content/Intent;

    .prologue
    if-nez p1, :has_intent

    return-void

    :has_intent
    const/4 v3, 0x0

    .line 19
    const-string/jumbo v4, "senderID"

    invoke-virtual {p1, v4}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    .line 22
    .local v0, "SenderID":Ljava/lang/String;
    :try_start_7
    invoke-static {p0}, Lcom/google/android/gms/iid/InstanceID;->getInstance(Landroid/content/Context;)Lcom/google/android/gms/iid/InstanceID;

    move-result-object v2

    .line 23
    .local v2, "instanceID":Lcom/google/android/gms/iid/InstanceID;
    const-string/jumbo v4, "GCM"

    const/4 v5, 0x0

    invoke-virtual {v2, v0, v4, v5}, Lcom/google/android/gms/iid/InstanceID;->getToken(Ljava/lang/String;Ljava/lang/String;Landroid/os/Bundle;)Ljava/lang/String;

    move-result-object v3
    :try_end_16
    .catch Ljava/lang/Throwable; {:try_start_7 .. :try_end_16} :catch_17

    goto :check_token

    .line 26
    :catch_17
    move-exception v1

    :check_token
    if-eqz v3, :use_fallback

    invoke-virtual {v3}, Ljava/lang/String;->length()I

    move-result v4

    if-nez v4, :send_token

    :use_fallback
    invoke-direct {p0}, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;->getOrCreateFallbackToken()Ljava/lang/String;

    move-result-object v3

    :send_token
    invoke-direct {p0, v3}, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationRegistrationService;->sendRegistrationToken(Ljava/lang/String;)V

    return-void
.end method
