.class public Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationPermissionRunnable;
.super Ljava/lang/Object;
.source "RNPushNotificationPermissionRunnable.java"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field private final activity:Landroid/app/Activity;


# direct methods
.method public constructor <init>(Landroid/app/Activity;)V
    .registers 2
    .param p1, "activity"    # Landroid/app/Activity;

    .prologue
    .line 1
    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    .line 2
    iput-object p1, p0, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationPermissionRunnable;->activity:Landroid/app/Activity;

    .line 3
    return-void
.end method


# virtual methods
.method public run()V
    .registers 4

    .prologue
    .line 6
    :try_start_0
    iget-object v0, p0, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationPermissionRunnable;->activity:Landroid/app/Activity;

    if-eqz v0, :cond_1c

    invoke-virtual {v0}, Landroid/app/Activity;->isFinishing()Z

    move-result v1

    if-nez v1, :cond_1c

    .line 7
    const/4 v1, 0x1

    new-array v1, v1, [Ljava/lang/String;

    const/4 v2, 0x0

    const-string/jumbo v0, "android.permission.POST_NOTIFICATIONS"

    aput-object v0, v1, v2

    .line 8
    iget-object v0, p0, Lcom/dieam/reactnativepushnotification/modules/RNPushNotificationPermissionRunnable;->activity:Landroid/app/Activity;

    const/16 v2, 0x1389

    invoke-virtual {v0, v1, v2}, Landroid/app/Activity;->requestPermissions([Ljava/lang/String;I)V
    :try_end_1a
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_1a} :catch_1d

    .line 12
    :cond_1c
    :goto_1c
    return-void

    .line 10
    :catch_1d
    move-exception v0

    goto :goto_1c
.end method
