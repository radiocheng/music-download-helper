pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts

import QtQuick.Effects
import EchoMusic.Controls
import EchoMusic.PluginSdk 1.0

EchoPluginPage {
    id: root

    readonly property var dataState: plugin.ui.state || ({})
    readonly property var tasks: dataState.tasks || []

    readonly property bool canPlayFile: !!dataState.canPlayFile

    readonly property string directoryText: String(dataState.directoryPath || dataState.directoryLabel || "")

    readonly property bool directoryLocked: Number(dataState.activeCount || 0) > 0
    readonly property string directoryLockedText: "有歌曲下载进行中，无法修改下载目录，请等待下载完成或清空全部"

    onDirectoryTextChanged: {
        if (!directoryField.activeFocus) directoryField.text = directoryText
    }
    readonly property bool dark: plugin.dark
    readonly property color ink: dark ? "#f4f5f7" : "#191c23"
    readonly property color muted: dark ? "#a8abb5" : "#656c79"
    readonly property color rule: dark ? "#3a3b40" : "#e3e6ec"
    readonly property color card: dark ? "#232326" : "#ffffff"
    readonly property color accent: plugin.accent
    readonly property bool wide: width > 720

    readonly property bool narrow: width < 620

    readonly property bool tiny: width < 460

    readonly property int radius: 8

    readonly property int radiusCompact: 6
    readonly property color face: dark ? "#2c2c31" : "#eff1f5"
    readonly property color faceHover: dark ? "#35353b" : "#e4e8f0"
    readonly property color faceDown: dark ? "#3f3f47" : "#d8dee9"
    readonly property color danger: dark ? "#ff8989" : "#bc383e"

    property string hoveredTaskId: ""

    property string swapTaskId: ""
    property string swapPrevPrimary: ""
    property bool swapPrevEnded: false

    property var lastTaskPrimaries: ({})

    readonly property int rowHeight: 68
    readonly property int rowTextHeight: 43

    readonly property int rowButtonHeight: 22
    readonly property int rowButtonWidth: narrow ? 32 : 96

    readonly property int coverEdge: 44
    readonly property int coverRadius: radius

    Timer {
        id: hoverClear
        interval: 120
        onTriggered: root.hoveredTaskId = ""
    }

    readonly property var qualityLabels: ["蝰蛇母带", "蝰蛇全景声", "蝰蛇超清", "Hi-Res", "无损 FLAC", "高品质 320K", "标准 128K", "自动"]
    readonly property var qualityKeys: ["viperTape", "viperAtmos", "viperClear", "hiRes", "flac", "higher", "standard", "automatic"]
    readonly property var conflictLabels: ["同名自动改名", "跳过已有文件", "覆盖同名文件"]
    readonly property var conflictKeys: ["rename", "skip", "replace"]

    readonly property color degradedTone: dark ? "#9aa0ac" : "#7b828f"

    readonly property color lyricTone: dark ? "#4ADE80" : "#16A34A"

    component ClickableHover: HoverHandler {
        cursorShape: parent && parent.enabled === false ? Qt.ArrowCursor : Qt.PointingHandCursor
    }

    component IconHint: ToolTip {
        id: iconHint
        property string label: ""
        delay: 320
        padding: 8
        visible: parent && parent.hovered && String(parent.text || "").length === 0
        text: iconHint.label
        background: Rectangle {
            radius: root.radius
            color: root.card
            border.width: 1
            border.color: root.rule
        }
        contentItem: Text {
            text: iconHint.label
            color: root.ink
            font.pixelSize: 11
        }
    }

    readonly property var qualityTones: ({
        "standard": "#64748B",
        "higher": "#8B5CF6",
        "flac": "#2563EB",
        "hiRes": "#F59E0B",
        "viperTape": "#E11D48",
        "viperClear": "#0891B2",
        "viperAtmos": "#7C3AED"
    })

    function qualityTone(key) {
        return root.qualityTones[String(key || "")] || root.muted
    }

    function taskTone(task) {
        var key = String((task && task.qualityKey) || "")
        if (root.qualityTones[key]) return root.qualityTones[key]
        var label = String((task && task.qualityLabel) || "")
        for (var i = 0; i < root.qualityKeys.length; i++) {
            if (root.qualityLabels[i] === label && root.qualityTones[root.qualityKeys[i]]) {
                return root.qualityTones[root.qualityKeys[i]]
            }
        }
        return root.muted
    }

    function toneAt(index) {
        return root.qualityTone(root.qualityKeys[index])
    }

    function tagFill(tone) {
        return Qt.rgba(tone.r, tone.g, tone.b, root.dark ? 0.28 : 0.18)
    }

    function tagEdge(tone) {
        return Qt.rgba(tone.r, tone.g, tone.b, root.dark ? 0.55 : 0.45)
    }

    function tagInk(tone) {
        return root.dark ? Qt.lighter(tone, 1.45) : tone
    }

    property string pendingDelete: ""
    property bool pendingDeleteFile: false
    property string pendingTaskTitle: ""
    property bool pendingTaskHasFile: false
    property string pendingTaskSize: ""
    property bool clearConfirmOpen: false
    property bool clearDeleteFiles: false

    function fileNameOf(task) {
        var path = String((task && task.stageText) || "").replace(/\\/g, "/")
        var cut = path.lastIndexOf("/")
        var name = cut >= 0 ? path.slice(cut + 1) : path
        return name || String((task && task.title) || "")
    }

    function taskById(id) {
        for (var i = 0; i < root.tasks.length; i += 1) {
            if (String(root.tasks[i].id) === String(id)) return root.tasks[i]
        }
        return null
    }

    onPendingDeleteChanged: {
        var target = root.pendingDelete.length > 0 ? root.taskById(root.pendingDelete) : null
        root.pendingDeleteFile = false
        root.pendingTaskTitle = target ? String(target.title || "") : ""
        root.pendingTaskHasFile = !!(target && target.hasFile)
        root.pendingTaskSize = target && target.fileSize > 0 ? root.bytes(target.fileSize) : ""
        deleteFileCheck.checked = false
    }

    onClearConfirmOpenChanged: {
        if (clearConfirmOpen) {
            clearDeleteCheck.checked = false
            clearDeleteFiles = false
        }
    }
    readonly property var queuePrompt: dataState.queuePrompt || null
    readonly property int pendingQueueTotal: queuePrompt ? Number(queuePrompt.total) || 0 : 0
    readonly property var pendingQueueTitles: queuePrompt ? (queuePrompt.titles || []) : []
    readonly property bool queueBlocked: !!(queuePrompt && queuePrompt.blocked)
    readonly property int queueLimit: queuePrompt ? Number(queuePrompt.limit) || 30 : 30
    property string filterKey: "active"
    property int lastActiveCount: 0

    onPageActiveChanged: {
        root.lastActiveCount = root.activeCount
        if (pageActive && root.activeCount > 0) root.filterKey = "active"
    }

    onActiveCountChanged: {
        if (root.pageActive && root.activeCount > root.lastActiveCount) root.filterKey = "active"
        root.lastActiveCount = root.activeCount
    }

    function setSetting(patch) {
        return !!plugin.executeCommand("download.settings", patch)
    }

    function act(id, action) {
        return !!plugin.executeCommand("download.action", { id: id, action: action })
    }

    function playTask(id) {
        return !!plugin.executeCommand("download.play", { id: id })
    }

    function removeTask(id, deleteFile) {
        return !!plugin.executeCommand("download.remove", { id: id, deleteFile: !!deleteFile })
    }

    readonly property string defaultTemplate: "{artist} - {title}"

    function ensureTemplate() {
        var value = String(templateField.text || "").trim()
        if (value.length > 0) return value
        if (typeof templateField.insert === "function") templateField.insert(0, root.defaultTemplate)
        else templateField.text = root.defaultTemplate
        templateField.cursorPosition = root.defaultTemplate.length
        root.setSetting({ template: root.defaultTemplate })
        return root.defaultTemplate
    }

    function templateTokenLabel(token) {
        if (token === "{artist}") return "歌手"
        if (token === "{title}") return "歌曲名"
        if (token === "{album}") return "专辑"
        if (token === "{quality}") return "音质"
        return String(token || "")
    }

    function templateTokenHint(token) {
        return String(token || "")
    }

    function insertTemplateToken(token) {
        var field = templateField
        var value = String(field.text || "")
        var pos = Math.max(0, Math.min(field.cursorPosition, value.length))
        var before = value.slice(0, pos)
        var after = value.slice(pos)
        var sep = ""
        if (before.length > 0) {
            if (/\s$/.test(before)) sep = /-\s+$/.test(before) ? "" : "- "
            else if (/-$/.test(before)) sep = " "
            else sep = " - "
        }
        var add = sep + token
        if (typeof field.insert === "function") {
            field.insert(pos, add)
        } else {
            field.text = before + add + after
        }
        field.cursorPosition = pos + add.length
        field.forceActiveFocus()

        var next = String(field.text || "").trim()
        if (next && next !== String(root.dataState.template || "")) root.setSetting({ template: next })
    }

    function qualityIndex() {
        var index = qualityKeys.indexOf(String(dataState.quality || "flac"))
        return index < 0 ? 4 : index
    }

    function conflictIndex() {
        var index = conflictKeys.indexOf(String(dataState.onConflict || "rename"))
        return index < 0 ? 0 : index
    }

    function bytes(value) {
        var n = Math.max(0, Number(value) || 0)
        if (n < 1024) return Math.round(n) + " B"
        if (n < 1048576) return (n / 1024).toFixed(1) + " KB"
        return (n / 1048576).toFixed(1) + " MB"
    }

    function speed(value) {
        var n = Number(value) || 0
        if (n <= 0) return ""
        if (n < 1048576) return (n / 1024).toFixed(0) + " KB/s"
        return (n / 1048576).toFixed(1) + " MB/s"
    }

    function isTerminal(state) {
        return ["completed", "failed", "canceled", "interrupted"].indexOf(String(state)) >= 0
    }

    function isDone(state) {
        return ["completed", "canceled", "interrupted"].indexOf(String(state)) >= 0
    }

    readonly property int activeCount: {
        var total = 0
        for (var i = 0; i < root.tasks.length; i += 1) {
            if (!root.isDone(root.tasks[i].state)) total += 1
        }
        return total
    }

    readonly property int doneCount: root.tasks.length - root.activeCount

    readonly property var visibleTasks: {
        var result = []
        for (var i = 0; i < root.tasks.length; i += 1) {
            var task = root.tasks[i]
            var ended = root.isDone(task.state)
            if (root.filterKey === "done" ? ended : !ended) result.push(task)
        }
        return result
    }

    function primaryOf(task) {
        if (!task) return ""
        var state = String(task.state || "")
        if (root.isTerminal(state)) {
            if (task.canRetry) return "retry"
            if (task.hasFile && root.canPlayFile) return "play"
            return "none"
        }
        if (task.canResume || state === "paused") return "resume"
        return "pause"
    }

    function noteTaskSwaps() {
        var list = root.tasks || []
        var previous = root.lastTaskPrimaries || ({})
        var next = ({})
        var changedId = ""
        var changedPrimary = ""
        var changedEnded = false
        for (var i = 0; i < list.length; i += 1) {
            var task = list[i]
            if (!task || !task.id) continue
            var id = String(task.id)
            var primary = root.primaryOf(task)
            var ended = root.isTerminal(task.state)
            next[id] = { primary: primary, ended: ended }
            var was = previous[id]
            if (changedId === "" && was && String(was.primary) !== String(primary)) {
                changedId = id
                changedPrimary = was.primary
                changedEnded = was.ended
            }
        }
        root.lastTaskPrimaries = next
        if (changedId !== "") {
            root.swapTaskId = changedId
            root.swapPrevPrimary = changedPrimary
            root.swapPrevEnded = changedEnded
            swapTimer.restart()
        }
    }

    onTasksChanged: root.noteTaskSwaps()

    Timer {
        id: swapTimer
        interval: 360
        onTriggered: root.swapTaskId = ""
    }

    function taskRowIndex(id) {
        for (var i = 0; i < taskModel.count; i += 1) {
            if (String(taskModel.get(i).task.id) === String(id)) return i
        }
        return -1
    }

    function syncTaskModel() {
        var rows = root.visibleTasks || []
        for (var i = taskModel.count - 1; i >= 0; i -= 1) {
            var keep = false
            for (var j = 0; j < rows.length; j += 1) {
                if (String(rows[j].id) === String(taskModel.get(i).task.id)) {
                    keep = true
                    break
                }
            }
            if (!keep) taskModel.remove(i)
        }
        for (var k = 0; k < rows.length; k += 1) {
            var row = rows[k]
            if (k < taskModel.count && String(taskModel.get(k).task.id) === String(row.id)) {
                taskModel.set(k, { task: row })
            } else {
                var at = root.taskRowIndex(row.id)

                if (at >= 0) taskModel.move(at, k, 1)
                else taskModel.insert(k, { task: row })
            }
        }
    }

    onVisibleTasksChanged: root.syncTaskModel()

    Component.onCompleted: {
        root.syncTaskModel()
    }

    function folderUrl(value) {
        var text = String(value || "").replace(/\\/g, "/").replace(/\/+$/, "")
        if (!text) return ""
        var drive = ""
        var match = /^([A-Za-z]):/.exec(text)
        if (match) {
            drive = match[1] + ":"
            text = text.slice(2)
        }
        if (text.charAt(0) !== "/") text = "/" + text
        var segments = text.split("/")
        var encoded = []
        for (var i = 0; i < segments.length; i += 1) {
            if (segments[i].length > 0) encoded.push(encodeURIComponent(segments[i]))
        }
        return "file:///" + drive + "/" + encoded.join("/")
    }

    function applyDirectoryPath(value) {
        var next = String(value || "").trim()
        if (!next || next === root.directoryText) {
            directoryField.text = root.directoryText
            return false
        }
        plugin.executeCommand("download.directoryPath", { path: next })
        directoryField.text = root.directoryText
        return true
    }

    readonly property var audioExtensions: [
        "mp3", "flac", "wav", "wave", "m4a", "aac", "ogg", "oga", "opus",
        "aiff", "aif", "ape", "dsf", "dff", "wma"
    ]

    function audioPathFromUrls(urls) {
        if (!urls || urls.length === 0) return ""
        var raw = String(urls[0])
        var lower = raw.toLowerCase()
        var path = ""
        if (lower.indexOf("file:///") === 0) path = raw.slice(8)
        else if (lower.indexOf("file://") === 0) path = raw.slice(7)
        else return ""
        try {
            path = decodeURIComponent(path)
        } catch (error) {}
        var dot = path.lastIndexOf(".")
        if (dot < 0) return ""
        var ext = path.slice(dot + 1).toLowerCase()
        if (root.audioExtensions.indexOf(ext) < 0) return ""
        return path.replace(/\//g, "\\")
    }

    function openDirectory() {
        var path = String(dataState.directoryPath || dataState.directoryLabel || "")
        if (!path) {
            plugin.toast.warning("还没有选择下载保存目录")
            return false
        }
        if (!/^([A-Za-z]:[\\/]|\/)/.test(path)) {
            plugin.toast.warning("宿主只给出了目录名「" + path + "」，无法定位到具体路径")
            return false
        }
        if (Qt.openUrlExternally(root.folderUrl(path))) return true
        plugin.toast.warning("系统没有打开目录，路径：" + path)
        return false
    }

    function stateLabel(name) {
        var names = {
            queued: "排队中", resolving: "解析音源", starting: "创建任务", connecting: "连接中",
            downloading: "下载中", paused: "已暂停", verifying: "校验中", committing: "保存中",
            completed: "已完成", failed: "失败", canceled: "已取消", interrupted: "已中断"
        }
        return names[name] || "等待中"
    }

    function stateColor(name) {
        if (name === "completed") return dark ? "#61d6ae" : "#127753"
        if (name === "failed") return danger
        if (name === "paused" || name === "interrupted") return dark ? "#ecc07b" : "#986017"
        return muted
    }

    function progress(task) {
        var total = Number(task.totalBytes) || 0
        var received = Number(task.receivedBytes) || 0
        if (!total || total <= 0) return task.state === "completed" ? 1 : 0
        return Math.max(0, Math.min(1, received / total))
    }

    Rectangle {
        anchors.fill: parent
        color: root.dark ? "#18181a" : "#fafbfc"
        z: -1
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: root.wide ? 24 : root.tiny ? 8 : root.narrow ? 12 : 16
        spacing: 14

        RowLayout {
            Layout.fillWidth: true
            spacing: 10

            Text {
                Layout.fillWidth: true
                text: "下载歌曲"
                color: root.ink
                font.pixelSize: 21
                font.weight: Font.DemiBold
            }
        }

        Rectangle {
            Layout.fillWidth: true
            implicitHeight: settingsLayout.implicitHeight + 24
            radius: root.radius + 2
            color: root.card
            border.width: 1
            border.color: root.rule

            ColumnLayout {
                id: settingsLayout
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: 12
                anchors.rightMargin: 12
                spacing: 10

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 10

                    Text {
                        visible: !root.tiny
                        text: "首选音质"
                        color: root.muted
                        font.pixelSize: 12
                    }
                    ComboBox {
                        id: qualityBox

                        Layout.preferredWidth: 168
                        Layout.minimumWidth: 104
                        Layout.maximumWidth: 168
                        Layout.fillWidth: root.narrow
                        Layout.preferredHeight: 28
                        model: root.qualityLabels
                        currentIndex: root.qualityIndex()
                        font.pixelSize: 12
                        leftPadding: 10
                        rightPadding: 26
                        topPadding: 0
                        bottomPadding: 0

                        contentItem: Text {
                            text: qualityBox.displayText
                            font: qualityBox.font
                            color: root.ink
                            verticalAlignment: Text.AlignVCenter
                            elide: Text.ElideRight
                        }

                        ClickableHover {}
                        background: Rectangle {
                            radius: root.radius
                            color: qualityBox.down || qualityBox.popup.visible ? root.faceDown
                                 : qualityBox.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: qualityBox.activeFocus || qualityBox.popup.visible ? root.accent : root.rule
                        }
                        indicator: EchoIcon {
                            name: "chevron-down"
                            x: qualityBox.width - width - 10
                            y: (qualityBox.height - height) / 2
                            width: 12
                            height: 12
                            color: qualityBox.popup.visible ? root.accent : root.muted
                            asynchronous: true
                        }

                        delegate: ItemDelegate {
                            id: qualityRow
                            required property int index
                            required property var modelData
                            width: qualityList.width
                            height: 32

                            leftPadding: 4
                            rightPadding: 10
                            topPadding: 0
                            bottomPadding: 0
                            highlighted: qualityBox.highlightedIndex === qualityRow.index
                            contentItem: Text {
                                text: qualityRow.modelData
                                font.pixelSize: 12
                                font.weight: qualityBox.currentIndex === qualityRow.index ? Font.DemiBold : Font.Normal
                                color: root.toneAt(qualityRow.index)
                                verticalAlignment: Text.AlignVCenter
                                elide: Text.ElideRight
                            }
                            background: Rectangle {
                                radius: root.radius
                                color: qualityBox.currentIndex === qualityRow.index
                                     ? root.tagFill(root.toneAt(qualityRow.index))
                                     : qualityRow.highlighted ? root.faceHover : "transparent"
                            }
                            onClicked: {
                                qualityBox.currentIndex = qualityRow.index
                                qualityBox.activated(qualityRow.index)
                                qualityBox.popup.close()
                            }
                        }
                        popup: Popup {
                            y: qualityBox.height + 6
                            width: qualityBox.width
                            padding: 6
                            margins: 0
                            closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
                            contentItem: ListView {
                                id: qualityList
                                implicitHeight: contentHeight
                                clip: true
                                boundsBehavior: Flickable.StopAtBounds
                                model: qualityBox.delegateModel
                                currentIndex: qualityBox.highlightedIndex
                            }
                            background: Rectangle {
                                radius: root.radius + 2
                                color: root.dark ? "#2a2a2f" : "#ffffff"
                                border.width: 1
                                border.color: root.rule
                            }
                        }
                        onActivated: root.setSetting({ quality: root.qualityKeys[index] })
                    }

                    Text {
                        visible: !root.tiny
                        Layout.leftMargin: root.tiny ? 0 : 12
                        text: "同名规则"
                        color: root.muted
                        font.pixelSize: 12
                    }
                    ComboBox {
                        id: conflictBox
                        Layout.preferredWidth: 176
                        Layout.minimumWidth: 108
                        Layout.maximumWidth: 176
                        Layout.fillWidth: root.narrow
                        Layout.preferredHeight: 28
                        model: root.conflictLabels
                        currentIndex: root.conflictIndex()
                        font.pixelSize: 12
                        leftPadding: 10
                        rightPadding: 26
                        topPadding: 0
                        bottomPadding: 0

                        contentItem: Text {
                            text: conflictBox.displayText
                            font: conflictBox.font
                            color: root.ink
                            verticalAlignment: Text.AlignVCenter
                            elide: Text.ElideRight
                        }

                        ClickableHover {}
                        background: Rectangle {
                            radius: root.radius
                            color: conflictBox.down || conflictBox.popup.visible ? root.faceDown
                                 : conflictBox.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: conflictBox.activeFocus || conflictBox.popup.visible ? root.accent : root.rule
                        }
                        indicator: EchoIcon {
                            name: "chevron-down"
                            x: conflictBox.width - width - 10
                            y: (conflictBox.height - height) / 2
                            width: 12
                            height: 12
                            color: conflictBox.popup.visible ? root.accent : root.muted
                            asynchronous: true
                        }
                        delegate: ItemDelegate {
                            id: conflictRow
                            required property int index
                            required property var modelData
                            width: conflictList.width
                            height: 32

                            leftPadding: 4
                            rightPadding: 10
                            topPadding: 0
                            bottomPadding: 0
                            highlighted: conflictBox.highlightedIndex === conflictRow.index
                            contentItem: Text {
                                text: conflictRow.modelData
                                font.pixelSize: 12
                                color: conflictBox.currentIndex === conflictRow.index ? root.accent : root.ink
                                verticalAlignment: Text.AlignVCenter
                                elide: Text.ElideRight
                            }
                            background: Rectangle {
                                radius: root.radius
                                color: conflictBox.currentIndex === conflictRow.index
                                     ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                                     : conflictRow.highlighted ? root.faceHover : "transparent"
                            }
                            onClicked: {
                                conflictBox.currentIndex = conflictRow.index
                                conflictBox.activated(conflictRow.index)
                                conflictBox.popup.close()
                            }
                        }
                        popup: Popup {
                            y: conflictBox.height + 6
                            width: conflictBox.width
                            padding: 6
                            margins: 0
                            closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
                            contentItem: ListView {
                                id: conflictList
                                implicitHeight: contentHeight
                                clip: true
                                boundsBehavior: Flickable.StopAtBounds
                                model: conflictBox.delegateModel
                                currentIndex: conflictBox.highlightedIndex
                            }
                            background: Rectangle {
                                radius: root.radius + 2
                                color: root.dark ? "#2a2a2f" : "#ffffff"
                                border.width: 1
                                border.color: root.rule
                            }
                        }
                        onActivated: root.setSetting({ onConflict: root.conflictKeys[index] })
                    }

                    Item { Layout.fillWidth: true }

                    Button {
                        ClickableHover {}
                        id: downloadCurrentBtn
                        IconHint { label: "下载当前播放的歌曲" }

                        text: root.narrow ? "" : "下载当前"
                        font.pixelSize: 12
                        leftPadding: root.narrow ? 9 : 12
                        rightPadding: root.narrow ? 9 : 16
                        topPadding: 7
                        bottomPadding: 7
                        background: Rectangle {
                            radius: root.radius

                            color: downloadCurrentBtn.down
                                 ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.26)
                                 : downloadCurrentBtn.hovered
                                 ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.20)
                                 : Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                            border.width: 1
                            border.color: root.accent
                        }
                        contentItem: RowLayout {
                            spacing: root.narrow ? 0 : 6
                            EchoIcon {
                                name: "cloud-download"
                                Layout.preferredWidth: 14
                                Layout.preferredHeight: 14
                                Layout.alignment: Qt.AlignVCenter
                                color: root.accent
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: downloadCurrentBtn.text
                                font: downloadCurrentBtn.font
                                color: root.accent
                            }
                        }
                        onClicked: {
                            root.ensureTemplate()
                            plugin.executeCommand("download.current", {})
                        }
                    }

                    Button {
                        ClickableHover {}
                        id: downloadQueueBtn
                        IconHint { label: "把播放队列全部加入下载" }
                        text: root.narrow ? "" : "下载队列"
                        font.pixelSize: 12
                        leftPadding: root.narrow ? 9 : 12
                        rightPadding: root.narrow ? 9 : 16
                        topPadding: 7
                        bottomPadding: 7
                        background: Rectangle {
                            radius: root.radius
                            color: downloadQueueBtn.down ? root.faceDown
                                 : downloadQueueBtn.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: root.rule
                        }
                        contentItem: RowLayout {
                            spacing: root.narrow ? 0 : 6
                            EchoIcon {
                                name: "clipboard-list"
                                Layout.preferredWidth: 14
                                Layout.preferredHeight: 14
                                Layout.alignment: Qt.AlignVCenter
                                color: root.ink
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: downloadQueueBtn.text
                                font: downloadQueueBtn.font
                                color: root.ink
                            }
                        }
                        onClicked: {
                            root.ensureTemplate()
                            plugin.executeCommand("download.queue", {})
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 10

                    Text {
                        visible: !root.tiny
                        text: "命名格式"
                        color: root.muted
                        font.pixelSize: 12
                    }
                    TextField {
                        id: templateField
                        Layout.fillWidth: true
                        placeholderText: "{artist} - {title}"
                        text: String(root.dataState.template || "")
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 12
                        topPadding: 6
                        bottomPadding: 6
                        color: root.ink
                        placeholderTextColor: root.muted
                        selectionColor: Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.28)
                        selectedTextColor: root.ink
                        background: Rectangle {
                            radius: root.radius
                            color: root.face
                            border.width: 1
                            border.color: templateField.activeFocus ? root.accent : root.rule
                        }
                        onEditingFinished: {

                            var next = text.trim()
                            if (!next) {
                                root.ensureTemplate()
                                return
                            }
                            if (next !== String(root.dataState.template || "")) {
                                root.setSetting({ template: next })
                            }
                        }
                    }

                    RowLayout {
                        visible: root.wide
                        spacing: 4

                        Text {
                            Layout.alignment: Qt.AlignVCenter
                            text: "可插入"
                            color: root.muted
                            font.pixelSize: 10
                        }

                        Repeater {
                            model: ["{artist}", "{title}", "{album}", "{quality}"]

                            delegate: Rectangle {
                                id: tokenChip
                                required property string modelData
                                implicitWidth: tokenText.implicitWidth + 12
                                implicitHeight: 20
                                radius: root.radius
                                color: tokenMouse.containsMouse ? root.faceHover : root.face
                                border.width: 1
                                border.color: tokenMouse.containsMouse ? root.muted : root.rule

                                Text {
                                    id: tokenText
                                    anchors.centerIn: parent

                                    text: root.templateTokenLabel(tokenChip.modelData)
                                    color: tokenMouse.containsMouse ? root.ink : root.muted
                                    font.pixelSize: 10
                                }

                                MouseArea {
                                    id: tokenMouse
                                    anchors.fill: parent
                                    hoverEnabled: true
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: root.insertTemplateToken(tokenChip.modelData)
                                }

                                ToolTip {
                                    id: tokenTip
                                    visible: tokenMouse.containsMouse
                                    delay: 320
                                    text: root.templateTokenHint(tokenChip.modelData)
                                    padding: 8
                                    background: Rectangle {
                                        radius: root.radius
                                        color: root.card
                                        border.width: 1
                                        border.color: root.rule
                                    }
                                    contentItem: Text {
                                        text: tokenTip.text
                                        color: root.ink
                                        font.pixelSize: 11
                                    }
                                }
                            }
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 10

                    Text {
                        visible: !root.tiny
                        text: "下载目录"
                        color: root.muted
                        font.pixelSize: 12
                    }
                    TextField {
                        id: directoryField
                        Layout.fillWidth: true
                        placeholderText: "还没有选择下载目录"
                        text: root.directoryText

                        readOnly: root.directoryLocked
                        opacity: root.directoryLocked ? 0.6 : 1
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 12
                        topPadding: 6
                        bottomPadding: 6
                        color: root.ink
                        placeholderTextColor: root.muted
                        selectionColor: Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.28)
                        selectedTextColor: root.ink
                        background: Rectangle {
                            radius: root.radius
                            color: root.face
                            border.width: 1
                            border.color: directoryField.activeFocus ? root.accent : root.rule
                        }
                        onEditingFinished: root.applyDirectoryPath(text)

                        MouseArea {
                            anchors.fill: directoryField
                            enabled: root.directoryLocked
                            acceptedButtons: Qt.LeftButton
                            cursorShape: Qt.ForbiddenCursor
                            onClicked: plugin.toast.warning(root.directoryLockedText)
                        }
                    }

                    Button {
                        ClickableHover {}
                        id: lyricsCheck
                        IconHint { label: "同时下载歌词，写成同名 .lrc" }
                        checkable: true
                        checked: root.dataState.downloadLyrics !== false
                        text: root.narrow ? "" : "下载歌词"
                        font.pixelSize: 12
                        leftPadding: root.narrow ? 9 : 12
                        rightPadding: root.narrow ? 9 : 14
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: lyricsCheck.checked
                                 ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                                 : lyricsCheck.down ? root.faceDown
                                 : lyricsCheck.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: lyricsCheck.checked ? root.accent : root.rule
                        }
                        contentItem: RowLayout {
                            spacing: root.narrow ? 0 : 6

                            Item {
                                Layout.preferredWidth: 14
                                Layout.preferredHeight: 14
                                Layout.alignment: Qt.AlignVCenter

                                Column {
                                    anchors.left: parent.left
                                    anchors.top: parent.top
                                    anchors.topMargin: 1
                                    spacing: 2
                                    Rectangle {
                                        width: 12
                                        height: 1.6
                                        radius: 0.8
                                        color: lyricsCheck.checked ? root.accent : root.muted
                                    }
                                    Rectangle {
                                        width: 8
                                        height: 1.6
                                        radius: 0.8
                                        color: lyricsCheck.checked ? root.accent : root.muted
                                    }
                                    Rectangle {
                                        width: 4
                                        height: 1.6
                                        radius: 0.8
                                        color: lyricsCheck.checked ? root.accent : root.muted
                                    }
                                }

                                Text {
                                    anchors.right: parent.right
                                    anchors.bottom: parent.bottom
                                    anchors.bottomMargin: -0.5
                                    text: "A"
                                    color: lyricsCheck.checked ? root.accent : root.muted
                                    font.pixelSize: 8
                                    font.bold: true
                                }
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: lyricsCheck.text
                                font: lyricsCheck.font
                                color: lyricsCheck.checked ? root.accent : root.ink
                            }
                        }
                        onClicked: root.setSetting({ downloadLyrics: checked })
                    }

                    Button {
                        ClickableHover {}
                        id: dirBtn

                        opacity: root.directoryLocked ? 0.6 : 1
                        IconHint { label: root.directoryLocked ? root.directoryLockedText
                                           : root.dataState.directoryReady ? "更换下载目录" : "选择下载目录" }

                        text: root.tiny ? "" : root.dataState.directoryReady ? "更换目录" : "选择目录"
                        font.pixelSize: 12
                        leftPadding: root.narrow ? 9 : 12
                        rightPadding: root.narrow ? 9 : 14
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: dirBtn.down ? root.faceDown
                                 : dirBtn.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: root.rule
                        }
                        contentItem: RowLayout {
                            spacing: root.narrow ? 0 : 6
                            EchoIcon {
                                name: "folder-plus"
                                Layout.preferredWidth: 14
                                Layout.preferredHeight: 14
                                Layout.alignment: Qt.AlignVCenter
                                color: root.ink
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: dirBtn.text
                                font: dirBtn.font
                                color: root.ink
                            }
                        }
                        onClicked: {

                            if (root.directoryLocked) {
                                plugin.toast.warning(root.directoryLockedText)
                                return
                            }
                            plugin.executeCommand("download.directory", {})
                        }
                    }

                    Button {
                        ClickableHover {}
                        id: openDirBtn
                        IconHint { label: "在资源管理器里打开下载目录" }

                        visible: !!root.dataState.directoryReady
                        text: root.narrow ? "" : "打开目录"
                        font.pixelSize: 12

                        leftPadding: root.narrow ? 9 : 12
                        rightPadding: root.narrow ? 9 : 14
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: openDirBtn.down ? root.faceDown
                                 : openDirBtn.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: root.rule
                        }
                        contentItem: RowLayout {
                            spacing: root.narrow ? 0 : 6
                            EchoIcon {
                                name: "folder-open"
                                Layout.preferredWidth: 14
                                Layout.preferredHeight: 14
                                Layout.alignment: Qt.AlignVCenter
                                color: root.ink
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: openDirBtn.text
                                font: openDirBtn.font
                                color: root.ink
                            }
                        }
                        onClicked: root.openDirectory()
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            spacing: 8

            Button {
                ClickableHover {}
                id: tabActiveBtn
                readonly property bool selected: root.filterKey === "active"
                text: "进行中 " + root.activeCount
                font.pixelSize: 12
                font.weight: tabActiveBtn.selected ? Font.DemiBold : Font.Normal
                leftPadding: 12
                rightPadding: 14
                topPadding: 6
                bottomPadding: 6
                background: Rectangle {
                    radius: root.radius

                    color: tabActiveBtn.selected
                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                         : tabActiveBtn.down ? root.faceDown
                         : tabActiveBtn.hovered ? root.faceHover
                         : "transparent"
                    border.width: 1
                    border.color: tabActiveBtn.selected ? root.accent
                                : tabActiveBtn.hovered ? root.muted
                                : root.rule
                    Behavior on color { ColorAnimation { duration: 110 } }
                }
                contentItem: RowLayout {
                    spacing: 6
                    EchoIcon {
                        name: "arrow-bar-down"
                        Layout.preferredWidth: 14
                        Layout.preferredHeight: 14
                        Layout.alignment: Qt.AlignVCenter
                        color: tabActiveBtn.selected ? root.accent : root.muted
                        asynchronous: true
                    }
                    Text {
                        Layout.alignment: Qt.AlignVCenter
                        text: tabActiveBtn.text
                        font: tabActiveBtn.font
                        color: tabActiveBtn.selected ? root.accent : root.ink
                    }
                }
                onClicked: root.filterKey = "active"
            }

            Button {
                ClickableHover {}
                id: tabDoneBtn
                readonly property bool selected: root.filterKey === "done"
                text: "已完成 " + root.doneCount
                font.pixelSize: 12
                font.weight: tabDoneBtn.selected ? Font.DemiBold : Font.Normal
                leftPadding: 12
                rightPadding: 14
                topPadding: 6
                bottomPadding: 6
                background: Rectangle {
                    radius: root.radius
                    color: tabDoneBtn.selected
                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                         : tabDoneBtn.down ? root.faceDown
                         : tabDoneBtn.hovered ? root.faceHover
                         : "transparent"
                    border.width: 1
                    border.color: tabDoneBtn.selected ? root.accent
                                : tabDoneBtn.hovered ? root.muted
                                : root.rule
                    Behavior on color { ColorAnimation { duration: 110 } }
                }
                contentItem: RowLayout {
                    spacing: 6
                    EchoIcon {
                        name: "check"
                        Layout.preferredWidth: 14
                        Layout.preferredHeight: 14
                        Layout.alignment: Qt.AlignVCenter
                        color: tabDoneBtn.selected ? root.accent : root.muted
                        asynchronous: true
                    }
                    Text {
                        Layout.alignment: Qt.AlignVCenter
                        text: tabDoneBtn.text
                        font: tabDoneBtn.font
                        color: tabDoneBtn.selected ? root.accent : root.ink
                    }
                }
                onClicked: root.filterKey = "done"
            }

            Item { Layout.fillWidth: true }

            Text {
                visible: root.filterKey === "active" && (root.dataState.totalSpeed || 0) > 0
                text: root.speed(root.dataState.totalSpeed)
                color: root.muted
                font.pixelSize: 12
            }

            Button {
                ClickableHover {}
                id: clearDoneBtn
                IconHint { label: "清空当前这一栏的下载记录" }

                visible: true
                enabled: root.visibleTasks.length > 0
                opacity: enabled ? 1 : 0.45
                text: root.narrow ? "" : "清空全部"
                font.pixelSize: 12
                leftPadding: root.narrow ? 9 : 12
                rightPadding: root.narrow ? 9 : 14
                topPadding: 6
                bottomPadding: 6
                background: Rectangle {
                    radius: root.radius

                    color: clearDoneBtn.down ? Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.28)
                         : clearDoneBtn.hovered ? Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.18)
                         : Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.1)
                    border.width: 1
                    border.color: Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.35)
                }
                contentItem: RowLayout {
                    spacing: root.narrow ? 0 : 6
                    EchoIcon {
                        name: "trash"
                        Layout.preferredWidth: 14
                        Layout.preferredHeight: 14
                        Layout.alignment: Qt.AlignVCenter
                        color: root.danger
                        asynchronous: true
                    }
                    Text {
                        Layout.alignment: Qt.AlignVCenter
                        text: clearDoneBtn.text
                        font: clearDoneBtn.font
                        color: root.danger
                    }
                }
                onClicked: root.clearConfirmOpen = true
            }

            Button {
                ClickableHover {}
                id: pauseAllBtn
                IconHint { label: "暂停所有进行中的下载" }

                text: root.narrow ? "" : "暂停全部"
                font.pixelSize: 12
                leftPadding: root.narrow ? 9 : 12
                rightPadding: root.narrow ? 9 : 14
                topPadding: 6
                bottomPadding: 6
                background: Rectangle {
                    radius: root.radius
                    color: pauseAllBtn.down ? root.faceDown
                         : pauseAllBtn.hovered ? root.faceHover
                         : "transparent"
                    border.width: 1
                    border.color: root.rule
                }
                contentItem: RowLayout {
                    spacing: root.narrow ? 0 : 6
                    EchoIcon {
                        name: "pause"
                        Layout.preferredWidth: 14
                        Layout.preferredHeight: 14
                        Layout.alignment: Qt.AlignVCenter
                        color: root.muted
                        asynchronous: true
                    }
                    Text {
                        Layout.alignment: Qt.AlignVCenter
                        text: pauseAllBtn.text
                        font: pauseAllBtn.font
                        color: root.ink
                    }
                }
                onClicked: plugin.executeCommand("download.pauseAll", {})
            }

            Button {
                ClickableHover {}
                id: resumeAllBtn
                IconHint { label: "继续所有已暂停的下载" }
                text: root.narrow ? "" : "继续全部"
                font.pixelSize: 12
                leftPadding: root.narrow ? 9 : 12
                rightPadding: root.narrow ? 9 : 14
                topPadding: 6
                bottomPadding: 6
                background: Rectangle {
                    radius: root.radius
                    color: resumeAllBtn.down ? root.faceDown
                         : resumeAllBtn.hovered ? root.faceHover
                         : "transparent"
                    border.width: 1
                    border.color: root.rule
                }
                contentItem: RowLayout {
                    spacing: root.narrow ? 0 : 6
                    EchoIcon {
                        name: "play"
                        Layout.preferredWidth: 14
                        Layout.preferredHeight: 14
                        Layout.alignment: Qt.AlignVCenter
                        color: root.muted
                        asynchronous: true
                    }
                    Text {
                        Layout.alignment: Qt.AlignVCenter
                        text: resumeAllBtn.text
                        font: resumeAllBtn.font
                        color: root.ink
                    }
                }
                onClicked: plugin.executeCommand("download.resumeAll", {})
            }
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.fillHeight: true
            radius: root.radius + 2
            color: root.card
            border.width: 1
            border.color: root.rule
            clip: true

            Text {
                anchors.centerIn: parent
                width: Math.min(parent.width - 48, 420)
                visible: root.visibleTasks.length === 0
                text: {
                    if (root.filterKey === "active") {
                        if (root.doneCount > 0) {
                            return "进行中暂无任务\n已完成 " + root.doneCount + " 个，点上方「已完成」查看"
                        }
                        return "进行中暂无任务\n在歌曲右键菜单或播放栏点「下载」即可开始"
                    }
                    return "还没有已完成的任务\n下载结束后会自动归到这里"
                }
                color: root.muted
                font.pixelSize: 13
                horizontalAlignment: Text.AlignHCenter
                lineHeight: 1.4
            }

            ListModel { id: taskModel }

            ListView {
                id: taskList
                anchors.fill: parent
                anchors.margins: 8
                spacing: 4
                clip: true
                model: taskModel
                ScrollBar.vertical: ScrollBar {}

                reuseItems: true
                cacheBuffer: 400

                delegate: Rectangle {
                    id: row
                    required property var task
                    required property int index
                    readonly property bool ended: root.isTerminal(task.state)

                    readonly property bool swapping: root.swapTaskId === String(task.id)
                    readonly property string primary: row.swapping ? root.swapPrevPrimary : root.primaryOf(row.task)
                    readonly property bool settledEnded: row.swapping ? root.swapPrevEnded : row.ended

                    readonly property string displayName: row.ended ? root.fileNameOf(row.task) : String(row.task.title || "")

                    readonly property string sizeText: {
                        if (!row.ended && row.task.totalBytes > 0) {
                            return root.bytes(row.task.receivedBytes) + " / " + root.bytes(row.task.totalBytes)
                        }
                        if (row.task.fileSize > 0) return root.bytes(row.task.fileSize)
                        return ""
                    }

                    width: taskList.width

                    height: root.rowHeight
                    radius: root.radius

                    readonly property bool filling: !row.ended && root.progress(row.task) > 0

                    color: row.filling ? "transparent"
                         : root.hoveredTaskId === row.task.id ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b,
                                                                       root.dark ? 0.2 : 0.13)
                         : row.task.degraded ? Qt.rgba(root.stateColor("paused").r, root.stateColor("paused").g,
                                                       root.stateColor("paused").b, root.dark ? 0.06 : 0.04)
                         : row.index % 2 === 1 ? Qt.rgba(root.ink.r, root.ink.g, root.ink.b, root.dark ? 0.045 : 0.03)
                         : "transparent"

                    HoverHandler {
                        id: rowHover
                        onHoveredChanged: {
                            if (rowHover.hovered) {
                                hoverClear.stop()
                                root.hoveredTaskId = row.task.id
                            } else {
                                hoverClear.restart()
                            }
                        }
                    }

                    Rectangle {
                        id: rowFill
                        anchors.left: parent.left
                        anchors.top: parent.top
                        anchors.bottom: parent.bottom

                        property real targetWidth: parent.width * root.progress(row.task)
                        property real fillVelocity: {
                            var total = Number(row.task.totalBytes) || 0
                            var rate = Number(row.task.bytesPerSecond) || 0
                            if (total > 0 && rate > 0) {

                                return Math.max(240, Math.min(parent.width * 8, parent.width * rate / total * 1.15))
                            }
                            return parent.width * 2.5
                        }

                        property bool jumping: false

                        property string fillTaskId: String(row.task.id)
                        width: 0
                        visible: row.filling
                        radius: root.radius

                        color: Qt.rgba(root.accent.r, root.accent.g, root.accent.b,
                                       root.hoveredTaskId === row.task.id
                                       ? (root.dark ? 0.30 : 0.22)
                                       : (root.dark ? 0.22 : 0.14))
                        z: -1

                        Behavior on width {
                            enabled: !rowFill.jumping
                            SmoothedAnimation {

                                velocity: rowFill.fillVelocity
                                reversingMode: SmoothedAnimation.Immediate
                            }
                        }

                        function snapFill() {
                            jumping = true
                            width = targetWidth
                            jumping = false
                        }

                        onFillTaskIdChanged: snapFill()
                        onTargetWidthChanged: {

                            if (targetWidth < width) snapFill()
                            else width = targetWidth
                        }
                        Component.onCompleted: snapFill()

                        Rectangle {
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.bottom: parent.bottom
                            width: 2
                            radius: 1

                            color: root.accent
                        }
                    }

                    RowLayout {
                        id: body
                        anchors.left: parent.left
                        anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.leftMargin: 12
                        anchors.rightMargin: 10
                        spacing: 10

                        Item {
                            id: coverBox
                            Layout.alignment: Qt.AlignVCenter
                            Layout.preferredWidth: root.coverEdge
                            Layout.preferredHeight: root.coverEdge

                            Rectangle {
                                anchors.fill: parent
                                radius: root.coverRadius
                                color: root.face
                                border.width: 1
                                border.color: root.rule
                            }
                            EchoIcon {
                                anchors.centerIn: parent
                                name: "music"
                                width: Math.round(coverBox.width * 0.5)
                                height: width
                                color: root.muted
                                asynchronous: true

                                visible: coverImage.status !== Image.Ready
                            }

                            Rectangle {
                                id: coverMask
                                anchors.fill: parent
                                radius: root.coverRadius
                                antialiasing: true
                                color: "white"
                                visible: false
                                layer.enabled: true
                            }
                            Image {
                                id: coverImage
                                anchors.fill: parent
                                asynchronous: true
                                cache: true
                                autoTransform: true

                                fillMode: Image.PreserveAspectCrop
                                source: String(row.task.cover || "")

                                sourceSize.width: Math.round(coverBox.width * 2)
                                sourceSize.height: Math.round(coverBox.height * 2)
                                visible: status === Image.Ready
                                layer.enabled: status === Image.Ready
                                layer.effect: MultiEffect {
                                    maskEnabled: true
                                    maskThresholdMin: 0.5
                                    maskSpreadAtMin: 1
                                    autoPaddingEnabled: false
                                    maskSource: coverMask
                                }
                            }
                        }

                        ColumnLayout {
                            id: content
                            Layout.fillWidth: true
                            Layout.preferredHeight: root.rowTextHeight
                            spacing: 5

                            RowLayout {
                                Layout.fillWidth: true
                                Layout.preferredHeight: 18
                                spacing: 8

                                Item {
                                    id: nameGroup
                                    Layout.fillWidth: true
                                    Layout.preferredHeight: Math.max(nameText.implicitHeight, nameSize.implicitHeight)

                                    Text {
                                        id: nameText
                                        anchors.left: parent.left
                                        anchors.verticalCenter: parent.verticalCenter

                                        width: Math.max(0, Math.min(implicitWidth, nameGroup.width -
                                                        (nameSize.visible ? nameSize.implicitWidth + 8 : 0)))
                                        text: row.displayName
                                        color: root.ink
                                        font.pixelSize: 13
                                        font.weight: Font.Medium
                                        elide: Text.ElideRight
                                    }

                                    Text {
                                        id: nameSize
                                        visible: row.ended && row.sizeText.length > 0
                                        anchors.left: nameText.right
                                        anchors.leftMargin: 8
                                        anchors.verticalCenter: parent.verticalCenter
                                        text: row.sizeText
                                        color: root.muted
                                        font.pixelSize: 11
                                    }
                                }
                            }

                            RowLayout {
                                Layout.fillWidth: true
                                Layout.preferredHeight: 20
                                spacing: 6

                                Text {
                                    Layout.alignment: Qt.AlignVCenter
                                    text: root.stateLabel(row.task.state)
                                    color: root.stateColor(row.task.state)
                                    font.pixelSize: 11
                                    font.weight: Font.DemiBold
                                }

                                Text {
                                    visible: !root.tiny && !row.ended && row.sizeText.length > 0
                                    Layout.alignment: Qt.AlignVCenter
                                    text: row.sizeText
                                    color: root.muted
                                    font.pixelSize: 11
                                }

                                Rectangle {
                                    id: degradedTagBox
                                    visible: !!row.task.degraded
                                    Layout.alignment: Qt.AlignVCenter
                                    implicitWidth: degradedTag.implicitWidth + 12
                                    implicitHeight: 18
                                    radius: 4
                                    color: root.tagFill(root.degradedTone)
                                    border.width: 1
                                    border.color: root.tagEdge(root.degradedTone)
                                    Text {
                                        id: degradedTag
                                        anchors.centerIn: parent
                                        text: "降档下载"
                                        color: root.tagInk(root.degradedTone)
                                        font.pixelSize: 10
                                    }
                                }

                                Rectangle {
                                    id: qualityChip
                                    visible: !!row.task.qualityLabel
                                    Layout.alignment: Qt.AlignVCenter
                                    implicitWidth: qualityPlain.implicitWidth + 12
                                    implicitHeight: 18
                                    radius: 4

                                    readonly property color tone: root.taskTone(row.task)
                                    color: root.tagFill(qualityChip.tone)
                                    border.width: 1
                                    border.color: root.tagEdge(qualityChip.tone)
                                    Text {
                                        id: qualityPlain
                                        anchors.centerIn: parent

                                        text: row.task.qualityLabel || "未知"
                                        color: root.tagInk(qualityChip.tone)
                                        font.pixelSize: 10
                                    }
                                }

                                Rectangle {
                                    id: lyricTagBox
                                    visible: row.ended && !!row.task.hasLyric
                                    Layout.alignment: Qt.AlignVCenter
                                    implicitWidth: lyricTag.implicitWidth + 12
                                    implicitHeight: 18
                                    radius: 4
                                    color: root.tagFill(root.lyricTone)
                                    border.width: 1
                                    border.color: root.tagEdge(root.lyricTone)
                                    Text {
                                        id: lyricTag
                                        anchors.centerIn: parent
                                        text: "有歌词"
                                        color: root.tagInk(root.lyricTone)
                                        font.pixelSize: 10
                                    }
                                }

                                Text {

                                    visible: !root.tiny && row.task.state === "downloading"
                                    Layout.alignment: Qt.AlignVCenter
                                    text: root.speed(row.task.bytesPerSecond)
                                    color: root.muted
                                    font.pixelSize: 11
                                }

                                Text {
                                    Layout.fillWidth: true
                                    Layout.alignment: Qt.AlignVCenter
                                    visible: !!row.task.errorMessage || (!row.ended && !!row.task.stageText)
                                    text: row.task.errorMessage || row.task.stageText || ""
                                    color: row.task.errorMessage ? root.danger : root.muted
                                    font.pixelSize: 11
                                    elide: Text.ElideRight
                                }
                            }
                        }

                        ColumnLayout {
                            id: sideActions
                            Layout.alignment: Qt.AlignVCenter | Qt.AlignRight

                            spacing: 8

                            Button {
                                ClickableHover {}
                                id: pauseBtn
                                IconHint { label: "暂停这条下载" }

                                visible: row.primary === "pause"
                                enabled: !row.swapping
                                opacity: enabled ? 1 : 0.45
                                Layout.alignment: Qt.AlignRight

                                Layout.preferredWidth: root.rowButtonWidth
                                Layout.preferredHeight: root.rowButtonHeight
                                text: root.narrow ? "" : "暂停下载"
                                font.pixelSize: 11
                                leftPadding: root.narrow ? 6 : 9
                                rightPadding: root.narrow ? 6 : 11
                                topPadding: 2
                                bottomPadding: 2
                                background: Rectangle {
                                    radius: root.radiusCompact

                                    color: pauseBtn.down
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.30)
                                         : pauseBtn.hovered
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.20)
                                         : Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                                    border.width: 1
                                    border.color: root.accent
                                }
                                contentItem: RowLayout {
                                    spacing: root.narrow ? 0 : 5
                                    Item { Layout.fillWidth: true }
                                    EchoIcon {
                                        name: "pause"
                                        Layout.preferredWidth: 12
                                        Layout.preferredHeight: 12
                                        Layout.alignment: Qt.AlignVCenter
                                        color: root.accent
                                        asynchronous: true
                                    }
                                    Text {
                                        Layout.alignment: Qt.AlignVCenter
                                        text: pauseBtn.text
                                        font: pauseBtn.font

                                        transform: Translate { y: -1 }
                                        color: root.accent
                                    }
                                    Item { Layout.fillWidth: true }
                                }
                                onClicked: root.act(row.task.id, "pause")
                            }

                            Button {
                                ClickableHover {}
                                id: resumeBtn
                                IconHint { label: "继续下载这条" }
                                visible: row.primary === "resume"
                                enabled: !row.swapping
                                opacity: enabled ? 1 : 0.45
                                Layout.alignment: Qt.AlignRight

                                Layout.preferredWidth: root.rowButtonWidth
                                Layout.preferredHeight: root.rowButtonHeight

                                text: root.narrow ? "" : "继续下载"
                                font.pixelSize: 11
                                leftPadding: root.narrow ? 6 : 9
                                rightPadding: root.narrow ? 6 : 11
                                topPadding: 2
                                bottomPadding: 2
                                background: Rectangle {
                                    radius: root.radiusCompact
                                    color: resumeBtn.down
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.30)
                                         : resumeBtn.hovered
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.20)
                                         : Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                                    border.width: 1
                                    border.color: root.accent
                                }
                                contentItem: RowLayout {
                                    spacing: root.narrow ? 0 : 5
                                    Item { Layout.fillWidth: true }
                                    EchoIcon {
                                        name: "play"
                                        Layout.preferredWidth: 12
                                        Layout.preferredHeight: 12
                                        Layout.alignment: Qt.AlignVCenter
                                        color: root.accent
                                        asynchronous: true
                                    }
                                    Text {
                                        Layout.alignment: Qt.AlignVCenter
                                        text: resumeBtn.text
                                        font: resumeBtn.font

                                        transform: Translate { y: -1 }
                                        color: root.accent
                                    }
                                    Item { Layout.fillWidth: true }
                                }
                                onClicked: root.act(row.task.id, "resume")
                            }

                            Button {
                                ClickableHover {}
                                id: retryBtn
                                IconHint { label: "重新下载这条" }
                                visible: row.primary === "retry"
                                enabled: !row.swapping
                                opacity: enabled ? 1 : 0.45
                                Layout.alignment: Qt.AlignRight

                                Layout.preferredWidth: root.rowButtonWidth
                                Layout.preferredHeight: root.rowButtonHeight
                                text: root.narrow ? "" : "重试"
                                font.pixelSize: 11
                                leftPadding: root.narrow ? 6 : 9
                                rightPadding: root.narrow ? 6 : 11
                                topPadding: 2
                                bottomPadding: 2
                                background: Rectangle {
                                    radius: root.radiusCompact
                                    color: retryBtn.down
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.30)
                                         : retryBtn.hovered
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.20)
                                         : Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                                    border.width: 1
                                    border.color: root.accent
                                }
                                contentItem: RowLayout {
                                    spacing: root.narrow ? 0 : 5
                                    Item { Layout.fillWidth: true }
                                    EchoIcon {
                                        name: "refresh"
                                        Layout.preferredWidth: 12
                                        Layout.preferredHeight: 12
                                        Layout.alignment: Qt.AlignVCenter
                                        color: root.accent
                                        asynchronous: true
                                    }
                                    Text {
                                        Layout.alignment: Qt.AlignVCenter
                                        text: retryBtn.text
                                        font: retryBtn.font

                                        transform: Translate { y: -1 }
                                        color: root.accent
                                    }
                                    Item { Layout.fillWidth: true }
                                }
                                onClicked: root.act(row.task.id, "retry")
                            }

                            Button {
                                ClickableHover {}
                                id: cancelBtn
                                IconHint { label: "取消这条下载" }

                                visible: !row.settledEnded
                                enabled: !row.swapping
                                opacity: enabled ? 1 : 0.45
                                Layout.alignment: Qt.AlignRight

                                Layout.preferredWidth: root.rowButtonWidth
                                Layout.preferredHeight: root.rowButtonHeight
                                text: root.narrow ? "" : "取消下载"
                                font.pixelSize: 11
                                leftPadding: root.narrow ? 6 : 9
                                rightPadding: root.narrow ? 6 : 11
                                topPadding: 2
                                bottomPadding: 2
                                background: Rectangle {
                                    radius: root.radiusCompact
                                    color: cancelBtn.down ? root.faceDown
                                         : cancelBtn.hovered ? root.faceHover
                                         : "transparent"
                                    border.width: 1
                                    border.color: root.rule
                                }
                                contentItem: RowLayout {
                                    spacing: root.narrow ? 0 : 5
                                    Item { Layout.fillWidth: true }
                                    EchoIcon {
                                        name: "x"
                                        Layout.preferredWidth: 12
                                        Layout.preferredHeight: 12
                                        Layout.alignment: Qt.AlignVCenter
                                        color: root.muted
                                        asynchronous: true
                                    }
                                    Text {
                                        Layout.alignment: Qt.AlignVCenter
                                        text: cancelBtn.text
                                        font: cancelBtn.font

                                        transform: Translate { y: -1 }
                                        color: root.muted
                                    }
                                    Item { Layout.fillWidth: true }
                                }
                                onClicked: root.act(row.task.id, "cancel")
                            }

                            Button {
                                ClickableHover {}
                                id: playBtn
                                IconHint { label: "播放已下载的文件" }
                                visible: row.primary === "play"
                                enabled: !row.swapping
                                opacity: enabled ? 1 : 0.45
                                Layout.alignment: Qt.AlignRight

                                Layout.preferredWidth: root.rowButtonWidth
                                Layout.preferredHeight: root.rowButtonHeight
                                text: root.narrow ? "" : "播放文件"
                                font.pixelSize: 11
                                leftPadding: root.narrow ? 6 : 9
                                rightPadding: root.narrow ? 6 : 11
                                topPadding: 2
                                bottomPadding: 2
                                background: Rectangle {
                                    radius: root.radiusCompact
                                    color: playBtn.down
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.30)
                                         : playBtn.hovered
                                         ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.20)
                                         : Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                                    border.width: 1
                                    border.color: root.accent
                                }
                                contentItem: RowLayout {
                                    spacing: root.narrow ? 0 : 5
                                    Item { Layout.fillWidth: true }
                                    EchoIcon {
                                        name: "play"
                                        Layout.preferredWidth: 12
                                        Layout.preferredHeight: 12
                                        Layout.alignment: Qt.AlignVCenter
                                        color: root.accent
                                        asynchronous: true
                                    }
                                    Text {
                                        Layout.alignment: Qt.AlignVCenter
                                        text: playBtn.text
                                        font: playBtn.font

                                        transform: Translate { y: -1 }
                                        color: root.accent
                                    }
                                    Item { Layout.fillWidth: true }
                                }
                                onClicked: root.playTask(row.task.id)
                            }

                            Button {
                                ClickableHover {}
                                id: deleteBtn
                                IconHint { label: "删除这条记录" }

                                visible: row.settledEnded
                                enabled: !row.swapping
                                opacity: enabled ? 1 : 0.45
                                Layout.alignment: Qt.AlignRight

                                Layout.preferredWidth: root.rowButtonWidth
                                Layout.preferredHeight: root.rowButtonHeight
                                text: root.narrow ? "" : "删除记录"
                                font.pixelSize: 11
                                leftPadding: root.narrow ? 6 : 9
                                rightPadding: root.narrow ? 6 : 11
                                topPadding: 2
                                bottomPadding: 2
                                background: Rectangle {

                                    radius: root.radiusCompact
                                    color: deleteBtn.down ? Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.28)
                                         : deleteBtn.hovered ? Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.18)
                                         : Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.1)
                                    border.width: 1
                                    border.color: Qt.rgba(root.danger.r, root.danger.g, root.danger.b, 0.35)
                                }
                                contentItem: RowLayout {
                                    spacing: root.narrow ? 0 : 5
                                    Item { Layout.fillWidth: true }
                                    EchoIcon {
                                        name: "trash"
                                        Layout.preferredWidth: 12
                                        Layout.preferredHeight: 12
                                        Layout.alignment: Qt.AlignVCenter
                                        color: root.danger
                                        asynchronous: true
                                    }
                                    Text {
                                        Layout.alignment: Qt.AlignVCenter
                                        text: deleteBtn.text
                                        font: deleteBtn.font

                                        transform: Translate { y: -1 }
                                        color: root.danger
                                    }
                                    Item { Layout.fillWidth: true }
                                }

                                onClicked: root.pendingDelete = row.task.id
                            }
                        }
                    }

                }
            }
        }

        Text {
            Layout.fillWidth: true
            text: "本插件只复用宿主登录态解析直链、按模板命名落盘。下载的文件仅供您自己学习交流，公开传播任何下载的文件所造成的版权纠纷自负。"
            color: root.muted
            font.pixelSize: 11
            lineHeight: 1.15
            wrapMode: Text.WordWrap
        }
    }

    Rectangle {
        anchors.fill: parent
        visible: root.pendingDelete.length > 0
        color: Qt.rgba(0, 0, 0, root.dark ? 0.55 : 0.35)
        z: 100

        MouseArea {
            anchors.fill: parent
            onClicked: root.pendingDelete = ""
        }

        Rectangle {
            anchors.centerIn: parent
            width: Math.min(380, root.width - 48)
            height: confirmContent.implicitHeight + 32
            radius: 12
            color: root.card
            border.width: 1
            border.color: root.rule

            MouseArea { anchors.fill: parent }

            ColumnLayout {
                id: confirmContent
                anchors.fill: parent
                anchors.margins: 16
                spacing: 12

                Text {
                    text: "删除这条记录？"
                    color: root.ink
                    font.pixelSize: 15
                    font.weight: Font.DemiBold
                }
                Text {
                    Layout.fillWidth: true
                    text: "「" + root.pendingTaskTitle + "」"
                    color: root.ink
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                    elide: Text.ElideRight
                    maximumLineCount: 2
                }
                Text {
                    Layout.fillWidth: true
                    text: root.pendingTaskHasFile
                          ? "默认只删除记录，磁盘上的音频和同名歌词都保留。"
                          : "这条记录没有已下载的文件，删除后不可恢复。"
                    color: root.muted
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }

                CheckBox {
                    id: deleteFileCheck
                    Layout.fillWidth: true
                    visible: root.pendingTaskHasFile
                    checked: false
                    spacing: 8
                    onToggled: root.pendingDeleteFile = checked
                    indicator: Rectangle {
                        implicitWidth: 16
                        implicitHeight: 16
                        radius: 4
                        x: deleteFileCheck.leftPadding
                        y: parent.height / 2 - height / 2
                        color: deleteFileCheck.checked ? root.danger
                             : root.dark ? "#2c2c31" : "#ffffff"
                        border.width: 1
                        border.color: deleteFileCheck.checked ? root.danger : root.rule

                        EchoIcon {
                            anchors.centerIn: parent
                            name: "check"
                            visible: deleteFileCheck.checked
                            width: 11
                            height: 11
                            color: "#ffffff"
                            asynchronous: true
                        }
                    }
                    contentItem: Text {
                        leftPadding: deleteFileCheck.indicator.width + deleteFileCheck.spacing
                        text: "同时删除已下载的文件和歌词" + (root.pendingTaskSize.length > 0 ? "（" + root.pendingTaskSize + "）" : "")
                        color: deleteFileCheck.checked ? root.danger : root.ink
                        font.pixelSize: 12
                        verticalAlignment: Text.AlignVCenter
                    }
                }

                Text {
                    Layout.fillWidth: true
                    visible: root.pendingTaskHasFile && root.pendingDeleteFile
                    text: "本地音频会一起删除，且不可撤销。"
                    color: root.danger
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Item { Layout.fillWidth: true }
                    Button {
                        ClickableHover {}
                        id: cancelDeleteBtn
                        text: "取消"
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 16
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: cancelDeleteBtn.down ? root.faceDown
                                 : cancelDeleteBtn.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: root.rule
                        }
                        contentItem: RowLayout {
                            spacing: 6
                            EchoIcon {
                                name: "x"
                                Layout.preferredWidth: 13
                                Layout.preferredHeight: 13
                                Layout.alignment: Qt.AlignVCenter
                                color: root.ink
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: cancelDeleteBtn.text
                                font: cancelDeleteBtn.font
                                color: root.ink
                            }
                        }
                        onClicked: root.pendingDelete = ""
                    }
                    Button {
                        ClickableHover {}
                        id: confirmDeleteBtn
                        text: "删除"
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 16
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: confirmDeleteBtn.down ? Qt.darker(root.danger, 1.18)
                                 : confirmDeleteBtn.hovered ? Qt.lighter(root.danger, 1.08)
                                 : root.danger
                        }
                        contentItem: RowLayout {
                            spacing: 6
                            EchoIcon {
                                name: "trash"
                                Layout.preferredWidth: 13
                                Layout.preferredHeight: 13
                                Layout.alignment: Qt.AlignVCenter
                                color: "#ffffff"
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: confirmDeleteBtn.text
                                font: confirmDeleteBtn.font
                                color: "#ffffff"
                            }
                        }
                        onClicked: {
                            var id = root.pendingDelete
                            var deleteFile = root.pendingDeleteFile
                            root.pendingDelete = ""
                            root.removeTask(id, deleteFile)
                        }
                    }
                }
            }
        }
    }

    Rectangle {
        anchors.fill: parent
        visible: root.clearConfirmOpen
        color: Qt.rgba(0, 0, 0, root.dark ? 0.55 : 0.35)
        z: 120

        MouseArea {
            anchors.fill: parent
            onClicked: root.clearConfirmOpen = false
        }

        Rectangle {
            anchors.centerIn: parent
            width: Math.min(380, root.width - 48)
            height: clearContent.implicitHeight + 32
            radius: 12
            color: root.card
            border.width: 1
            border.color: root.rule

            MouseArea { anchors.fill: parent }

            ColumnLayout {
                id: clearContent
                anchors.fill: parent
                anchors.margins: 16
                spacing: 12

                Text {
                    text: root.filterKey === "done" ? "清空已完成记录？" : "清空进行中任务？"
                    color: root.ink
                    font.pixelSize: 15
                    font.weight: Font.DemiBold
                }
                Text {
                    Layout.fillWidth: true
                    text: root.filterKey === "done"
                          ? "只清当前「已完成」栏里的 " + root.doneCount +
                            " 条记录，「进行中」栏不受影响。"
                          : "只清当前「进行中」栏里的 " + root.activeCount +
                            " 条任务，会先取消再移除，「已完成」栏不受影响。"
                    color: root.muted
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }

                CheckBox {
                    id: clearDeleteCheck

                    visible: root.filterKey === "done"
                    Layout.fillWidth: true
                    checked: false
                    spacing: 8
                    onToggled: root.clearDeleteFiles = checked
                    indicator: Rectangle {
                        implicitWidth: 16
                        implicitHeight: 16
                        radius: 4
                        x: clearDeleteCheck.leftPadding
                        y: parent.height / 2 - height / 2
                        color: clearDeleteCheck.checked
                             ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.16)
                             : root.dark ? "#2c2c31" : "#ffffff"
                        border.width: 1
                        border.color: clearDeleteCheck.checked ? root.accent : root.rule

                        EchoIcon {
                            anchors.centerIn: parent
                            name: "check"
                            visible: clearDeleteCheck.checked
                            width: 11
                            height: 11
                            color: root.accent
                            asynchronous: true
                        }
                    }
                    contentItem: Text {
                        leftPadding: clearDeleteCheck.indicator.width + clearDeleteCheck.spacing
                        text: "同时删除已下载的音频和歌词文件"
                        color: clearDeleteCheck.checked ? root.danger : root.ink
                        font.pixelSize: 12
                        verticalAlignment: Text.AlignVCenter
                    }
                }

                Text {
                    Layout.fillWidth: true
                    visible: root.clearDeleteFiles
                    text: "勾选后，已完成记录对应的本地音频会一起删除，且不可撤销。"
                    color: root.danger
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Item { Layout.fillWidth: true }
                    Button {
                        ClickableHover {}
                        id: cancelClearBtn
                        text: "取消"
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 16
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: cancelClearBtn.down ? root.faceDown
                                 : cancelClearBtn.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: root.rule
                        }
                        contentItem: RowLayout {
                            spacing: 6
                            EchoIcon {
                                name: "x"
                                Layout.preferredWidth: 13
                                Layout.preferredHeight: 13
                                Layout.alignment: Qt.AlignVCenter
                                color: root.ink
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: cancelClearBtn.text
                                font: cancelClearBtn.font
                                color: root.ink
                            }
                        }
                        onClicked: root.clearConfirmOpen = false
                    }

                    Button {
                        ClickableHover {}
                        id: confirmClearBtn
                        text: "清空"
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 16
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: confirmClearBtn.down ? Qt.darker(root.danger, 1.18)
                                 : confirmClearBtn.hovered ? Qt.lighter(root.danger, 1.08)
                                 : root.danger
                        }
                        contentItem: RowLayout {
                            spacing: 6
                            EchoIcon {
                                name: "trash"
                                Layout.preferredWidth: 13
                                Layout.preferredHeight: 13
                                Layout.alignment: Qt.AlignVCenter
                                color: "#ffffff"
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: confirmClearBtn.text
                                font: confirmClearBtn.font
                                color: "#ffffff"
                            }
                        }
                        onClicked: {

                            var deleteFiles = root.filterKey === "done" && root.clearDeleteFiles
                            var scope = root.filterKey
                            root.clearConfirmOpen = false
                            root.clearDeleteFiles = false
                            plugin.executeCommand("download.clearAll", { deleteFiles: deleteFiles, scope: scope })
                        }
                    }
                }
            }
        }
    }

    Rectangle {
        anchors.fill: parent
        visible: !!root.queuePrompt
        color: Qt.rgba(0, 0, 0, root.dark ? 0.55 : 0.35)
        z: 110

        MouseArea {
            anchors.fill: parent
            onClicked: plugin.executeCommand("download.queue", { cancel: true })
        }

        Rectangle {
            anchors.centerIn: parent
            width: Math.min(400, root.width - 48)
            height: Math.min(root.height - 64, queueContent.implicitHeight + 32)
            radius: 12
            color: root.card
            border.width: 1
            border.color: root.rule
            clip: true

            MouseArea { anchors.fill: parent }

            ColumnLayout {
                id: queueContent
                anchors.fill: parent
                anchors.margins: 16
                spacing: 10

                Text {
                    text: "下载整个播放队列？"
                    color: root.ink
                    font.pixelSize: 15
                    font.weight: Font.DemiBold
                }
                Text {
                    Layout.fillWidth: true
                    text: "共 " + root.pendingQueueTotal + " 首，按顺序逐个下载（同时只跑 1 个，避免接口被限流）。"
                    color: root.muted
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }
                Text {
                    Layout.fillWidth: true
                    visible: root.queueBlocked
                    text: "超出上限：一次最多下载 " + root.queueLimit + " 首，队列现在有 "
                          + root.pendingQueueTotal + " 首，已禁止下载。请先删减队列里的歌曲。"
                    color: root.danger
                    font.pixelSize: 12
                    wrapMode: Text.WordWrap
                }

                Rectangle {
                    Layout.fillWidth: true
                    Layout.preferredHeight: Math.min(220, Math.max(44, root.pendingQueueTitles.length * 22 + 16))
                    radius: root.radius
                    color: root.dark ? "#141416" : "#f3f5f7"
                    border.width: 1
                    border.color: root.rule
                    clip: true

                    ListView {
                        anchors.fill: parent
                        anchors.margins: 8
                        model: root.pendingQueueTitles
                        clip: true
                        boundsBehavior: Flickable.StopAtBounds
                        ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

                        delegate: Text {
                            required property var modelData
                            required property int index
                            width: ListView.view.width
                            text: (index + 1) + ". " + modelData
                            color: root.ink
                            font.pixelSize: 12
                            elide: Text.ElideRight
                            topPadding: 4
                            bottomPadding: 4
                        }
                    }
                }

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8
                    Item { Layout.fillWidth: true }

                    Button {
                        ClickableHover {}
                        id: cancelQueueBtn
                        text: "取消"
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 16
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: cancelQueueBtn.down ? root.faceDown
                                 : cancelQueueBtn.hovered ? root.faceHover
                                 : root.face
                            border.width: 1
                            border.color: root.rule
                        }
                        contentItem: RowLayout {
                            spacing: 6
                            EchoIcon {
                                name: "x"
                                Layout.preferredWidth: 13
                                Layout.preferredHeight: 13
                                Layout.alignment: Qt.AlignVCenter
                                color: root.ink
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: cancelQueueBtn.text
                                font: cancelQueueBtn.font
                                color: root.ink
                            }
                        }
                        onClicked: plugin.executeCommand("download.queue", { cancel: true })
                    }

                    Button {
                        ClickableHover {}
                        id: confirmQueueBtn
                        text: root.queueBlocked ? "无法下载" : "开始下载"
                        enabled: !root.queueBlocked
                        opacity: enabled ? 1 : 0.5
                        font.pixelSize: 12
                        leftPadding: 12
                        rightPadding: 16
                        topPadding: 6
                        bottomPadding: 6
                        background: Rectangle {
                            radius: root.radius
                            color: confirmQueueBtn.down ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.30)
                                 : confirmQueueBtn.hovered ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.20)
                                 : Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)
                            border.width: 1
                            border.color: root.accent
                        }
                        contentItem: RowLayout {
                            spacing: 6
                            EchoIcon {
                                name: "cloud-download"
                                Layout.preferredWidth: 13
                                Layout.preferredHeight: 13
                                Layout.alignment: Qt.AlignVCenter
                                color: root.accent
                                asynchronous: true
                            }
                            Text {
                                Layout.alignment: Qt.AlignVCenter
                                text: confirmQueueBtn.text
                                font: confirmQueueBtn.font
                                color: root.accent
                            }
                        }
                        onClicked: {
                            plugin.executeCommand("download.queue", { confirm: true })
                        }
                    }
                }
            }
        }
    }

    DropArea {
        id: audioDrop
        anchors.fill: parent
        onEntered: function (drag) { drag.accepted = root.audioPathFromUrls(drag.urls) !== "" }
        onDropped: function (drop) {
            var path = root.audioPathFromUrls(drop.urls)
            drop.accepted = path !== ""
            if (path) plugin.executeCommand("download.playPath", { path: path })
        }

        Rectangle {
            anchors.fill: parent
            visible: audioDrop.containsDrag
            radius: root.radius
            color: root.dark ? "#e61b1b1f" : "#e6ffffff"
            border.width: 2
            border.color: root.accent
            Text {
                anchors.centerIn: parent
                text: "松手播放这个本地音乐"
                color: root.ink
                font.pixelSize: 14
            }
        }
    }
}
