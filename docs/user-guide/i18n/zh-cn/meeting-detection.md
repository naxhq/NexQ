---
sourceHash: 3a5448556a77
sidebarLabel: 会议检测
description: NexQ 检测 Zoom、Teams、Meet 等通话，自动开始并在通话结束时结束会议。
---

# 会议检测 {#meeting-detection}

当 Zoom、Microsoft Teams、Google Meet、Webex 或其他通话应用中开始通话时，NexQ 会注意到。对每个应用，你可以选择会发生什么：NexQ 询问你、自己开始会议，或者不去管这个应用。通话结束时，NexQ 也可以同时结束会议。

会议检测在 Windows、macOS 14（Sonoma）或更高版本，以及使用 PipeWire 的 Linux 上可用。它在 Mac 或 Linux 上能识别什么取决于你的系统：见 [macOS 和 Linux](#macos-and-linux)。在无法使用的地方，开关是关闭的，并会说明原因。

## 工作方式 {#how-it-works}

NexQ 每 3 秒检查一次是哪个应用在使用你的麦克风（你可以把间隔改成每 1 秒到每 10 秒）。每次检查只需几毫秒。当一个通话应用占用麦克风达几秒时，NexQ 就把它当作一场会议。**在会议开始之前，它从不收听音频**：它只读取是哪个进程打开了麦克风，以及该应用的窗口标题。

- **桌面应用。** 通话应用一旦使用麦克风就算数。
- **浏览器。** Chrome、Edge、Firefox、Brave、Opera、Vivaldi、Arc，以及 Mac 上的 Safari，只有在当前标签页是通话时才算数。浏览器也会把麦克风用于其他用途，比如语音输入和录音工具。
- **每通电话只提示一次。** 如果你关掉了提示，同一通电话不会再次提示。应用释放麦克风约 10 秒后，通话就算结束。
- **录制时绝不提示。** 已有 NexQ 会议在进行时，不会出现提示。

## 会检测哪些应用 {#which-apps-are-detected}

| 应用 | 桌面应用 | 在浏览器中（标签页标题） | 默认 |
|---|---|---|---|
| Zoom | Zoom | “Zoom Meeting”或“Zoom Webinar” | 询问 |
| Microsoft Teams | Teams | “... \| Microsoft Teams” | 询问 |
| Google Meet | 无 | “Meet - ...”或“Google Meet” | 询问 |
| Webex | Webex | “Webex” | 询问 |
| GoTo | GoTo、GoToMeeting | “GoTo Meeting”、“GoToMeeting”、“GoTo Webinar”、“GoToWebinar” | 询问 |
| RingCentral | RingCentral、RingCentral Meetings | “RingCentral” | 询问 |
| Whereby | 无 | “Whereby” | 询问 |
| Jitsi | Jitsi Meet | 标题中含“Jitsi”，自行托管的也一样 | 询问 |
| Gather | Gather | “Gather”或“Gather Town” | 不询问 |
| Element | Element | “Element” | 不询问 |
| Slack huddles | Slack | 写有“huddle”的 Slack 页面或弹出窗口 | 不询问 |
| Discord | Discord | “Discord” | 不询问 |
| WhatsApp | WhatsApp | “WhatsApp” | 不询问 |

聊天类应用默认是关闭的，因为那里的通话只是附带功能，而且语音消息也会占用麦克风。如果你在那里开会，请在设置中把它打开。

不在这个列表里的应用不会被检测。如果仍想录制它，请自己开始会议。

## macOS 和 Linux {#macos-and-linux}

所有受支持的系统都能识别桌面通话应用。对于浏览器标签页中的通话，NexQ 必须读取浏览器窗口的标题，而并不是每个系统都允许这样做：

| 系统 | 浏览器标签页中的通话 |
|---|---|
| macOS 14 或更高版本 | 在**系统设置 > 隐私与安全性 > 辅助功能**中允许 NexQ 之后即可识别。录屏权限也可以。 |
| X11 上的 Linux | 可以 |
| KDE Plasma（Wayland）上的 Linux | 可以 |
| 其他 Wayland 桌面（例如 GNOME）上的 Linux | 在 Firefox 中可以。其他浏览器只有运行在 XWayland 下时才可以。 |

缺少某项条件时，**设置 > 常规 > 检测会议**中会说明。在 Mac 上，那里的**在系统设置中允许**会请求该权限。

如果通话应用在你静音时释放了麦克风，NexQ 可能把它当作通话结束。出现倒计时时点击**继续**，或者关闭[随通话一起结束会议](#ending-the-meeting-when-the-call-ends)。

## 为每个应用选择会发生什么 {#choose-what-happens-for-each-app}

打开**设置 > 常规 > 检测会议**。在**在以下应用中开始通话时**下，每个应用有三个选项：

| 选项 | NexQ 会做什么 |
|---|---|
| **询问** | 在屏幕顶部显示提示。点击**启动 NexQ** 即可开始。 |
| **自动开始** | 不询问就开始会议。它会安静地开始：会议窗口不会从通话中夺走屏幕或键盘。 |
| **不询问** | 不去管这个应用。 |

会议类应用默认是**询问**。聊天类应用（Gather、Element、Slack huddles、Discord、WhatsApp）默认是**不询问**。

自动开始的会议以通话命名（通话没有标题时以应用命名），归入你的默认工作区，并使用该工作区的场景开始；如果工作区没有场景，则使用**开始为**。

### 如果你用过早期版本 {#if-you-used-an-earlier-version}

早期版本对 Zoom、Teams、Google Meet、Webex、Slack 和 Discord 各有一个开关。NexQ 会保留你的选择：原来开着的应用现在是**询问**，原来关着的现在是**不询问**。所以原本默认关闭的 Slack 和 Discord，除非你改过，否则仍是**不询问**。3.3.0 中新增的应用采用上面的默认值。不会有任何应用被替你切换成**自动开始**。

## 会议名称 {#the-meeting-name}

当应用显示通话标题时，提示会自动填入这个标题：

| 应用 | 标题来源 |
|---|---|
| Microsoft Teams | 会议窗口的标题（`Weekly sync \| Microsoft Teams` 得到“Weekly sync”） |
| Google Meet | 当 Meet 显示日历事件的名称时，取标签页标题。单纯的会议代码（`abc-defg-hij`）表示没有标题。 |
| Zoom | Zoom 的会议窗口通常只叫“Zoom Meeting”，所以名称常常是空的。 |
| Webex | 会议窗口的标题（如果有的话） |
| GoTo、RingCentral、Whereby、Jitsi | 在浏览器中，是标签页标题去掉应用名称后剩下的部分。它们的桌面应用不显示标题。 |
| Slack、Discord、WhatsApp、Element、Gather | 无。那里的通话以某个人或某个房间命名，所以 NexQ 使用应用的名称。 |

点击提示中的名称即可输入你自己的。NexQ 会把它放在通常的名称前面，并用破折号把两者连起来。如果你输入 `Weekly sync`，会议就叫 `Weekly sync`，加一个破折号，再加 `Meeting 2026-10-23 15:02`。没有标题时，则改为应用的名称在前，例如 `Zoom`，加一个破折号，再加 `Meeting 2026-10-23 15:02`。

**启动 NexQ** 旁边的箭头用来为这通电话选择会议类型（团队会议、面试、讲座……），工作区按钮则用来选择工作区。

## 胶囊条 {#the-pill}

一旦会议从通话中开始，无论你按了**启动 NexQ** 还是该应用设为**自动开始**，提示都会变成屏幕顶部的一个小胶囊条：**会议已开始 · Zoom**。它有两个按钮：

- **撤销**会结束会议并删除它。它只在会议开始后的前 60 秒内出现。之后按钮变成**结束**，它会停止会议并保留下来。
- **打开**会调出会议窗口。自动开始的会议在你按下它之前不会打扰你。

胶囊条会在约 4 秒后自动消失。把鼠标悬停在它上面，或用键盘聚焦它，可以让它最多保持 15 秒。之后它还是会关闭，所以留在上面的鼠标也不能让它一直待着。**Esc** 可以关闭它。

## 通话结束时结束会议 {#ending-the-meeting-when-the-call-ends}

**通话结束时结束会议**默认开启，升级时也保持开启。它只适用于由检测到的通话开始的会议。你自己开始的会议，或线下会议，绝不会这样被结束。

通话结束时，会出现一个胶囊条：**通话已结束 · 将在 30 秒后结束**。

- **继续**会取消倒计时。这场会议不再被自动结束。
- **立即结束**会马上结束会议，就像你按了停止一样。
- 什么都不做，会议会在 30 秒后结束。如果通话在此之前恢复（你重新加入了），倒计时会取消。

重新加入和切换音频设备都很短，不会计入：只有通话消失约 10 秒之后，倒计时才会开始。如果另一通电话接替了它，例如你离开了 Zoom 通话并加入了 Teams 里的一通，第一场会议会立即结束，新的通话则按它所属应用的选择来处理（提示、自动开始，或什么都不做）。

在**设置 > 常规 > 检测会议**下关闭这个开关，就不会有会议自己结束。

## 其他设置 {#other-settings}

**设置 > 常规 > 检测会议**还有：

- **开/关。** 检测默认开启。
- **开始为。** 提示开始会议时使用的会议类型。
- **提示显示时长。** 30 秒、1 分钟（默认）、2 分钟，或通话结束前。鼠标在提示上面时，计时器会暂停。
- **检查通话。** NexQ 检查的频率：每 1、2、3（默认）、5 或 10 秒。

键盘：**Enter** 开始会议，**Esc** 关闭提示。当[共享屏幕时隐藏](../../README.md#privacy)开启时，提示和胶囊条也会在屏幕共享中隐藏。

请务必告知其他参与者，会议正在被转录。
