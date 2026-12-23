import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const qml = await readFile(path.resolve(here, '..', 'DownloadPage.qml'), 'utf8');
const entry = await readFile(path.resolve(here, '..', 'entry.mjs'), 'utf8');

test('进行中 / 已完成 分两组并可按 filterKey 切换', () => {
  assert.ok(qml.includes('property string filterKey: "active"'), '默认停在进行中');
  assert.ok(qml.includes('readonly property var visibleTasks'), '列表按分组过滤');
  assert.ok(qml.includes('text: "进行中 " + root.activeCount'));
  assert.ok(qml.includes('text: "已完成 " + root.doneCount'));
  assert.ok(qml.includes('onClicked: root.filterKey = "active"'));
  assert.ok(qml.includes('onClicked: root.filterKey = "done"'));
});

test('宿主侧 publish 提供分组计数与真实目录路径', () => {
  assert.ok(entry.includes('doneCount: doneCount'));
  assert.ok(entry.includes("directoryPath: directoryLabel || ''"));
  assert.ok(qml.includes('dataState.directoryPath'));
  assert.ok(qml.includes('readonly property int doneCount'));
});

test('打开目录走 file:// + Qt.openUrlExternally，并带降级提示', () => {
  assert.ok(qml.includes('function openDirectory()'));
  assert.ok(qml.includes('function folderUrl(value)'));
  assert.ok(qml.includes('Qt.openUrlExternally(root.folderUrl(path))'));
  assert.ok(qml.includes('plugin.toast.warning("系统没有打开目录，路径：" + path)'));
  assert.ok(qml.includes('visible: !!root.dataState.directoryReady'), '没有授权目录时不显示按钮');
});

test('音质下拉包含蝰蛇母带 / 全景声 / 超清 / Hi-Res', () => {
  assert.ok(qml.includes('["viperTape", "viperAtmos", "viperClear", "hiRes", "flac", "higher", "standard", "automatic"]'));
  assert.ok(qml.includes('"蝰蛇母带"'));
  assert.ok(qml.includes('"蝰蛇全景声"'));
  assert.ok(qml.includes('"Hi-Res"'));
  for (const quality of ['viperTape', 'viperAtmos', 'viperClear', 'hiRes']) {
    assert.ok(entry.includes(`'${quality}'`), '宿主侧必须接受音质 ' + quality);
    assert.ok(entry.includes(quality + ':'), '音质标签/标记要覆盖 ' + quality);
  }
  assert.ok(entry.includes("if (preferred === 'viperTape') return ['viperTape', 'flac', 'higher', 'standard']"));
  assert.ok(entry.includes("if (preferred === 'viperAtmos') return ['viperAtmos', 'viperClear', 'flac', 'higher', 'standard']"));
});

test('按钮、下拉框、输入框圆角统一且不超过 8px', () => {
  assert.ok(qml.includes('readonly property int radius: 8'), '圆角基准 8px');
  assert.ok(!qml.includes('radius: height / 2'), '不再用半高胶囊圆角');
  const buttons = (qml.match(/^\s*Button \{/gm) || []).length;
  const rounded = (qml.match(/radius: root\.radius\b/g) || []).length;
  assert.ok(buttons >= 15, '按钮数量应覆盖页面全部操作，实际 ' + buttons);
  assert.ok(rounded >= buttons, '按钮背景都要用 root.radius，实际 ' + rounded + '/' + buttons);
  const combos = (qml.match(/^\s*ComboBox \{/gm) || []).length;
  const fields = (qml.match(/^\s*TextField \{/gm) || []).length;
  assert.ok(combos === 2 && fields === 2, '音质 / 同名下拉 + 命名输入框 + 下载目录输入框');
  assert.ok(qml.includes('background: Rectangle {\n                            radius: root.radius\n                            color: root.face'),
    '输入框背景同样圆角');
});

test('窄窗口下排版自适应', () => {
  assert.ok(qml.includes('readonly property bool narrow: width < 620'), '要有窄窗口断点');
  assert.ok(qml.includes('anchors.margins: root.wide ? 24 : root.tiny ? 8 : root.narrow ? 12 : 16'),
    '窄窗口收紧外边距，极窄再收一档');
  assert.ok(qml.includes('Layout.minimumWidth: 104') && qml.includes('Layout.minimumWidth: 108'),
    '两个下拉框窄窗口下可压缩');
  assert.ok(qml.includes('Layout.fillWidth: root.narrow'), '压缩时两个下拉平分剩下的宽度');
  for (const label of ['打开目录', '下载当前', '下载队列', '清空全部', '暂停全部', '继续全部', '删除记录']) {
    assert.ok(qml.includes('root.narrow ? "" : "' + label + '"'), label + ' 在窄窗口下退成纯图标');
  }
});

test('命名元素按钮写类型，悬停看实际格式', () => {
  assert.ok(qml.includes('function templateTokenLabel(token)'), '要有占位符 → 类型的映射');
  for (const [token, label] of [['{artist}', '歌手'], ['{title}', '歌曲名'], ['{album}', '专辑'], ['{quality}', '音质']]) {
    assert.ok(qml.includes('if (token === "' + token + '") return "' + label + '"'), token + ' 对应 ' + label);
  }
  assert.ok(qml.includes('text: root.templateTokenLabel(tokenChip.modelData)'), '按钮文案用类型');
  assert.ok(qml.includes('function templateTokenHint(token)'), '悬停提示另外给');
  assert.ok(qml.includes('return String(token || "")'), '提示里只写占位符本身，不加前缀');
  assert.ok(qml.includes('text: root.templateTokenHint(tokenChip.modelData)'), '提示文案跟着元素走');
  assert.ok(!qml.includes('text: tokenChip.modelData'), '按钮上不再直接显示 {artist} 这种占位符');
  assert.ok(qml.includes('visible: tokenMouse.containsMouse'), '悬停才显示');
  assert.ok(qml.includes('delay: 320'), '停一下再弹，避免扫过去满屏气泡');
});

test('极窄窗口下进一步让位', () => {
  assert.ok(qml.includes('readonly property bool tiny: width < 460'), '要有极窄窗口断点');
  const hiddenLabels = (qml.match(/visible: !root\.tiny/g) || []).length;
  assert.ok(hiddenLabels >= 5, '字段标签、大小、速度都要在极窄时让位，实际 ' + hiddenLabels);
  assert.ok(qml.includes('text: root.tiny ? "" : root.dataState.directoryReady ? "更换目录" : "选择目录"'),
    '「更换目录」极窄时也只留图标');
  assert.ok(qml.includes('visible: !root.tiny && !row.ended && row.sizeText.length > 0'),
    '进行中的大小文字极窄时隐藏');
  assert.ok(qml.includes('visible: !root.tiny && row.task.state === "downloading"'),
    '速度文字极窄时隐藏');
  assert.ok(qml.includes('Layout.leftMargin: root.tiny ? 0 : 12'), '标签隐藏后不再留左间距');
});

test('下载目录挪进设置区：标签 + 可编辑路径框 + 两个按钮', () => {
  const settingsAt = qml.indexOf('id: settingsLayout');
  const tabsAt = qml.indexOf('id: tabActiveBtn');
  assert.ok(settingsAt > 0 && tabsAt > settingsAt, '设置卡片还在');
  const settings = qml.slice(settingsAt, tabsAt);

  const header = qml.slice(0, settingsAt);
  assert.ok(!header.includes('保存到'), '标题下面不再写「保存到 …」');
  assert.ok(!header.includes('id: openDirBtn') && !header.includes('id: dirBtn'), '两个目录按钮也搬出标题栏');

  assert.ok(settings.includes('text: "下载目录"'), '标签叫「下载目录」');
  assert.ok(settings.includes('id: directoryField'), '接一个输入框');
  assert.ok(settings.includes('text: root.directoryText'), '框里显示宿主给的授权路径');
  assert.ok(settings.includes('onEditingFinished: root.applyDirectoryPath(text)'), '改完路径按回车/失焦提交');
  const fieldAt = settings.indexOf('id: directoryField');
  const openAt = settings.indexOf('id: openDirBtn');
  const dirAt = settings.indexOf('id: dirBtn');
  assert.ok(fieldAt > 0 && dirAt > fieldAt && openAt > dirAt, '按钮在输入框右侧，先更换再打开');

  assert.ok(entry.includes("ctx.registerCommand('download.directoryPath'"), '有按路径切目录的命令');
  assert.ok(entry.includes('ctx.files.listGrants()'), '按授权列表匹配，不认裸路径');
  assert.ok(qml.includes('readonly property string directoryText'), '页面有个统一的目录文本');
});

test('下载目录行：文本框右侧是下载歌词勾选框，行尾只留两个目录按钮', () => {
  const settingsAt = qml.indexOf('id: settingsLayout');
  const tabsAt = qml.indexOf('id: tabActiveBtn');
  const row = qml.slice(qml.indexOf('id: directoryField', settingsAt), tabsAt);

  const fieldAt = row.indexOf('id: directoryField');
  const checkAt = row.indexOf('id: lyricsCheck');
  const dirAt = row.indexOf('id: dirBtn');
  assert.ok(fieldAt >= 0 && checkAt > fieldAt && dirAt > checkAt, '勾选框贴着文本框右侧');
  const box = row.slice(checkAt, dirAt);
  assert.ok(box.includes('checkable: true'), '是个开关');
  assert.ok(box.includes('checked: root.dataState.downloadLyrics !== false'), '勾选状态跟设置同步');
  assert.ok(box.includes('root.setSetting({ downloadLyrics: checked })'), '点了就写回设置');

  assert.ok(box.includes('leftPadding: root.narrow ? 9 : 12') && box.includes('rightPadding: root.narrow ? 9 : 14'));
  assert.ok(box.includes('topPadding: 6') && box.includes('bottomPadding: 6'));
  assert.ok(box.includes('radius: root.radius') && box.includes('border.color: lyricsCheck.checked ? root.accent : root.rule'));

  assert.ok(!qml.includes('把音频文件拖进这个页面也能直接播放'), '行尾不再挂说明文字');
});

test('按钮精简成纯图标后居中', () => {
  const ids = ['openDirBtn', 'dirBtn', 'downloadCurrentBtn', 'downloadQueueBtn', 'clearDoneBtn',
    'pauseAllBtn', 'resumeAllBtn', 'deleteBtn'];
  for (const id of ids) {
    const at = qml.indexOf('id: ' + id);
    assert.ok(at > 0, '找不到按钮 ' + id);
    const body = qml.indexOf('contentItem: RowLayout {', at);
    const block = qml.slice(at, body);
    const l = /leftPadding: root\.narrow \? (\d+)/.exec(block);
    const r = /rightPadding: root\.narrow \? (\d+)/.exec(block);
    assert.ok(l && r, id + ' 的内边距要跟着窄窗口走');
    assert.equal(l[1], r[1], id + ' 只剩图标时左右内边距必须相等，否则图标偏一边');
    const sp = qml.slice(body, qml.indexOf('EchoIcon', body));
    assert.ok(/spacing: root\.narrow \? 0 : \d+/.test(sp), id + ' 没有文字时图标与空文本之间不能再留间距');
  }
});

test('所有按钮都带手型光标', () => {
  const buttons = (qml.match(/^\s*Button \{/gm) || []).length;

  const combos = (qml.match(/^\s*ComboBox \{/gm) || []).length;
  const hovers = (qml.match(/ClickableHover \{\}/g) || []).length;
  assert.equal(hovers, buttons + combos, '每个按钮和下拉框都要套一个手型光标，实际 ' + hovers + '/' + (buttons + combos));
  assert.equal(combos, 2, '设置区就两个下拉框');
  assert.ok(qml.includes('component ClickableHover: HoverHandler {'), '统一用一个内联组件');
  assert.ok(qml.includes('cursorShape: Qt.PointingHandCursor'), '手型光标');
});

test('每个按钮左侧都有宿主图标', () => {
  const buttons = (qml.match(/^\s*Button \{/gm) || []).length;
  const icons = (qml.match(/EchoIcon \{/g) || []).length;
  assert.ok(icons >= buttons, '按钮数与图标数不匹配：' + icons + '/' + buttons);
  assert.ok(qml.includes('import EchoMusic.Controls'), '图标组件来自宿主 Controls 模块');
  for (const glyph of ['folder-open', 'folder-plus', 'cloud-download', 'clipboard-list', 'pause', 'play', 'refresh', 'trash', 'check', 'chevron-down']) {
    assert.ok(qml.includes('name: "' + glyph + '"'), '缺少图标 ' + glyph);
  }
});

test('音质 / 同名下拉改矮但中文完整，降档在记录里可见', () => {
  assert.ok(qml.includes('Layout.preferredWidth: 168'), '音质下拉宽度保持 168');
  assert.ok(qml.includes('Layout.preferredWidth: 176'), '同名下拉加宽到 176，避免选项文字被截');
  assert.equal((qml.match(/Layout\.preferredHeight: 28/g) || []).length >= 2, true, '两个下拉压到 28 高');
  const contents = (qml.match(/contentItem: Text \{/g) || []).length;
  assert.ok(contents >= 2, '自带 TextField 会截字，必须换成纯 Text');
  assert.ok(qml.includes('text: qualityBox.displayText') && qml.includes('text: conflictBox.displayText'));
  assert.ok(qml.includes('verticalAlignment: Text.AlignVCenter'), '文字垂直居中');
  assert.ok(!qml.includes('leftPadding: qualityBox.leftPadding') && !qml.includes('leftPadding: conflictBox.leftPadding'),
    'contentItem 不能再叠加控件内边距，否则文字被推右、左边多出一截留白');
  assert.ok(qml.includes('leftPadding: 10\n                        rightPadding: 26'), '两个下拉的文字离左边框 10');
  assert.equal((qml.match(/leftPadding: 4/g) || []).length, 2, '展开列表项左缘和输入框文字对齐（弹层 6 + 4）');
  const header = qml.slice(0, qml.indexOf('delegate: Rectangle {'));
  assert.ok(!header.includes('topPadding: 3'), '下拉不再靠 3px 内边距硬压');
  assert.ok(qml.includes('visible: !!row.task.degraded'), '降档标记只给降档记录');
  assert.ok(qml.includes('text: "降档下载"'), '降档只挂一个「降档下载」，不再堆「请求 X · 实际 Y」');
  assert.ok(!qml.includes('"请求 " + (row.task.requestedLabel'), '请求档位文案已去掉');
  assert.ok(!qml.includes('未实测'), '档位由接口确定，界面上不再有「未实测」的说法');
  assert.ok(qml.includes('visible: !!row.task.qualityLabel'), '实际档位标签始终按档位显示');
  assert.ok(qml.indexOf('text: "降档下载"') < qml.indexOf('id: qualityChip'),
    '顺序是「降档下载 → 实际档位」，降档标记挂在音质标签左边');
});

test('下拉弹层换成软件同款样式', () => {
  const popups = (qml.match(/popup: Popup \{/g) || []).length;
  assert.equal(popups, 2, '音质 / 同名两个下拉都要自绘弹层');
  assert.ok(qml.includes('padding: 6'), '弹层内边距跟宿主选项弹窗一致');
  assert.ok(qml.includes('radius: root.radius + 2'), '弹层圆角比控件大一号');
  assert.ok(qml.includes('id: qualityList') && qml.includes('id: conflictList'), '弹层里用 ListView 承载选项');
  assert.ok(qml.includes('model: qualityBox.delegateModel') && qml.includes('model: conflictBox.delegateModel'),
    '选项来源仍是 ComboBox 的 delegateModel');
  assert.ok(qml.includes('id: qualityRow') && qml.includes('id: conflictRow'), '两个下拉各有自己的选项行');
  assert.ok(qml.includes('height: 32'), '选项行 32 高');
  assert.ok(!qml.includes('background: Rectangle {\n            radius: 4'),
    '不再留 Basic 默认白底列表样式');
  assert.ok(qml.includes('Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)'), '当前档用强调色淡底');
  assert.ok(qml.includes('border.color: qualityBox.activeFocus || qualityBox.popup.visible ? root.accent : root.rule'),
    '弹层打开时输入框描边跟着强调色');
});

test('音质标签与展开列表用同一档位色', () => {
  assert.ok(qml.includes('readonly property var qualityTones'), '要有档位色表');
  assert.ok(qml.includes('"viperTape": "#E11D48"') && qml.includes('"hiRes": "#F59E0B"'),
    '档位色取宿主原值');
  assert.ok(qml.includes('function qualityTone(key)') && qml.includes('function toneAt(index)'),
    '档位色和列表行色都从同一张表来');
  assert.ok(qml.includes('readonly property color tone: root.taskTone(row.task)'),
    '音质标签的档位色统一由 taskTone 算');
  assert.ok((qml.match(/color: root\.tagFill\(qualityChip\.tone\)/g) || []).length === 1,
    '音质标签底色是档位色的半透明版');
  assert.ok((qml.match(/border\.color: root\.tagEdge\(qualityChip\.tone\)/g) || []).length === 1,
    '描边同样取档位色，不能是灰的');
  assert.ok((qml.match(/root\.tagFill\(root\.degradedTone\)/g) || []).length === 1,
    '「已降档」是状态标记，底色用单独的中性灰');
  assert.ok((qml.match(/color: root\.tagInk\(qualityChip\.tone\)/g) || []).length === 1,
    '音质标签文字同样取档位色');
  assert.ok(qml.includes('function taskTone(task)'), '老记录只有标签时按标签反查档位色，不退成灰');
  assert.ok(qml.includes('readonly property color degradedTone'), '灰色单独定义一条属性');
  assert.ok(qml.includes('color: root.toneAt(qualityRow.index)'), '展开列表逐项用自己的档位色');
  assert.ok(qml.includes('? root.tagFill(root.toneAt(qualityRow.index))'), '当前项底色也是档位色淡填充');
  assert.ok(!qml.includes('root.tagFill(root.accent)'), '标签不再跟强调色走');
});

test('记录列表隔行加一层淡底色', () => {
  assert.ok(qml.includes('required property int index'), '委托要拿到行号才能隔行');
  assert.ok(qml.includes('row.index % 2 === 1 ? Qt.rgba(root.ink.r, root.ink.g, root.ink.b'),
    '奇数行铺一层淡的墨色底，深浅主题各自按 ink 取色');
  assert.ok(qml.includes('root.dark ? 0.045 : 0.03'), '底色要压得很淡，只做分隔不抢内容');
  const rowStart = qml.indexOf('id: row');
  const rowBlock = qml.slice(rowStart, rowStart + 2600);
  assert.ok(rowBlock.indexOf('root.hoveredTaskId === row.task.id') < rowBlock.indexOf('row.index % 2 === 1'),
    '悬停色优先于隔行底纹');
  assert.ok(qml.includes('root.hoveredTaskId === row.task.id ? Qt.rgba(root.accent.r, root.accent.g, root.accent.b'),
    '悬停用主题强调色的淡填充，而不是灰底');
  assert.ok(qml.includes('HoverHandler {') && !qml.includes('rowMouse'),
    '行悬停用 HoverHandler，子按钮吃到鼠标时行高亮不灭');
  assert.ok(qml.includes('root.dark ? 0.2 : 0.13'), '淡填充要够看得见');
  assert.ok(!qml.includes('#2b2b30'), '旧的灰底悬停色已去掉');
});

test('记录行大小紧贴文件名，删除记录合并成一个按钮', () => {
  assert.ok(qml.includes('anchors.left: nameText.right'), '大小用 anchors 贴住文件名，不留弹性空隙');
  assert.ok(qml.includes('if (row.task.fileSize > 0) return root.bytes(row.task.fileSize)'),
    '已完成显示落盘大小');
  assert.ok(qml.includes('readonly property string displayName'), '已完成显示真实落盘文件名');
  assert.ok(qml.includes('function fileNameOf(task)'));
  assert.ok(qml.includes('visible: !root.tiny && !row.ended && row.sizeText.length > 0'));
  assert.ok(qml.includes('root.bytes(row.task.receivedBytes) + " / " + root.bytes(row.task.totalBytes)'),
    '进行中显示已下载 / 总长');
  assert.ok(qml.includes('if (row.task.fileSize > 0) return root.bytes(row.task.fileSize)'),
    '已完成显示落盘大小');
  assert.ok(!qml.includes('text: "移除记录"') && !qml.includes('text: "删除文件"'),
    '移除记录 / 删除文件合成一个按钮');
  assert.ok(qml.includes('root.narrow ? "" : "删除记录"'));
  assert.ok(qml.includes('"删除这条记录？"'), '点删除记录先确认');
  assert.ok(qml.includes('id: deleteFileCheck'), '确认窗里要有同时删文件的勾选框');
  assert.ok(qml.includes('"同时删除已下载的文件和歌词"'));
  assert.ok(qml.includes('root.removeTask(id, deleteFile)'), '勾选状态随确认一起提交');
  assert.ok(qml.includes('onPendingDeleteChanged'), '每次打开复位勾选');
});

test('命名元素可点击插入，元素之间自动补 -', () => {
  assert.ok(qml.includes('function insertTemplateToken(token)'), '插值函数存在');
  assert.ok(qml.includes('model: ["{artist}", "{title}", "{album}", "{quality}"]'), '四个命名元素都要能点');
  assert.ok(qml.includes('onClicked: root.insertTemplateToken(tokenChip.modelData)'), '点击落到插入函数');
  assert.ok(qml.includes('sep = " - "'), '两个元素之间默认补「 - 」');
  assert.ok(qml.includes('/-\\s+$/.test(before)'), '已经有连字符时不重复补');
  assert.ok(qml.includes('field.cursorPosition = pos + add.length'), '光标停在插入内容之后');
  assert.ok(qml.includes('root.setSetting({ template: next })'), '插入后同步保存模板');
});

test('设置区标签改成首选音质 / 同名规则 / 命名格式', () => {
  assert.ok(qml.includes('text: "首选音质"'), '音质标签改成「首选音质」');
  assert.ok(!qml.includes('text: "音质选择"'), '旧的「音质选择」不再出现');
  assert.ok(qml.includes('text: "同名规则"'), '同名标签改成「同名规则」');
  assert.ok(qml.includes('text: "命名格式"'), '命名标签改成「命名格式」');
  assert.ok(!/text: "(音质|同名|命名)"/.test(qml), '不再有旧的两字标签');
  const label = qml.slice(qml.indexOf('text: "同名规则"') - 120, qml.indexOf('text: "同名规则"'));
  assert.ok(label.includes('Layout.leftMargin: root.tiny ? 0 : 12'), '同名规则左侧留出间隔（极窄时不留）');
});

test('两个下拉框鼠标移上去都是手型', () => {
  const quality = qml.slice(qml.indexOf('id: qualityBox'), qml.indexOf('onActivated: root.setSetting({ quality'));
  const conflict = qml.slice(qml.indexOf('id: conflictBox'), qml.indexOf('onActivated: root.setSetting({ onConflict'));
  assert.ok(quality.includes('ClickableHover {}'), '首选音质下拉挂手型');
  assert.ok(conflict.includes('ClickableHover {}'), '同名规则下拉挂手型');
  assert.ok(qml.includes('component ClickableHover: HoverHandler {'), '用的是统一那颗手型组件');
});

test('命名框空着也能下载，默认 {artist} - {title}', () => {
  assert.ok(qml.includes('property string defaultTemplate: "{artist} - {title}"'), '默认模板');
  assert.ok(qml.includes('function ensureTemplate()'), '下载前兜底填默认模板');
  assert.equal((qml.match(/root\.ensureTemplate\(\)/g) || []).length, 3,
    '「下载当前」「下载队列」以及输入框失焦都走兜底');
  assert.ok(entry.includes("const pattern = String(template || '').trim() || DEFAULT_SETTINGS.template;"),
    '宿主侧空白模板也回落到默认');
  assert.ok(entry.includes('const fallback = fillTemplate(DEFAULT_SETTINGS.template, track, quality)'),
    '替换后为空时不能用带占位符的模板当文件名');
  assert.ok(entry.includes(': DEFAULT_SETTINGS.template;'), '清空模板等于恢复默认');
});

test('行内操作贴右纵排，不再有打开位置', () => {
  const start = qml.indexOf('delegate: Rectangle {');
  const block = qml.slice(start, qml.indexOf('text: "本插件只复用宿主登录态', start));
  assert.ok(!block.includes('已保存到下载目录'), '已完成不再在右侧重复显示路径/文件名');
  assert.ok(block.includes('id: sideActions'), '右侧按钮独立成一列');
  assert.ok(block.includes('Layout.alignment: Qt.AlignVCenter | Qt.AlignRight'), '整列贴右并上下居中');
  assert.ok(block.includes('spacing: 8'), '按钮之间 8，上下留白才能整除（68 - 52 = 16）');
  const sideAt = block.indexOf('id: sideActions');
  const delAt = block.indexOf('id: deleteBtn');
  assert.ok(sideAt > 0 && delAt > sideAt, '删除记录在右列里');

  assert.ok(!block.includes('openFileBtn') && !block.includes('打开位置'), '右列里不该再出现打开位置');
  assert.ok(block.includes('visible: !!row.task.errorMessage || (!row.ended && !!row.task.stageText)'),
    '失败原因仍要显示');
});

test('底部有版权免责提示', () => {
  assert.ok(qml.includes('仅供您自己学习交流'), '要有"仅供您自己学习交流"的说明');
  assert.ok(qml.includes('公开传播任何下载的文件所造成的版权纠纷自负'), '要有公开传播自负其责的说明');
  const line = qml.split('\n').find((row) => row.includes('仅供您自己学习交流')) || '';
  assert.ok(line.length <= 90, '文案要短，不超过一行 90 字符');
});

test('一键暂停 / 继续全部下载', () => {
  assert.ok(qml.includes('root.narrow ? "" : "暂停全部"'), '要有暂停全部按钮');
  assert.ok(qml.includes('root.narrow ? "" : "继续全部"'), '要有继续全部按钮');
  assert.ok(qml.includes('plugin.executeCommand("download.pauseAll", {})'));
  assert.ok(qml.includes('plugin.executeCommand("download.resumeAll", {})'));

  const clearAt = qml.indexOf('id: clearDoneBtn');
  const pauseAt = qml.indexOf('id: pauseAllBtn');
  const resumeAt = qml.indexOf('id: resumeAllBtn');
  assert.ok(clearAt > 0 && pauseAt > clearAt && resumeAt > pauseAt, '顺序应为 清空全部 → 暂停全部 → 继续全部');
  assert.ok(qml.includes('name: "pause"') && qml.includes('name: "play"'), '按钮带暂停/播放图标');
});

test('清空全部需要确认，并可勾选同时删文件', () => {
  assert.ok(qml.includes('property bool clearConfirmOpen: false'));
  assert.ok(qml.includes('onClicked: root.clearConfirmOpen = true'), '点按钮先开确认窗');
  assert.ok(qml.includes('root.narrow ? "" : "清空全部"'), '按钮改成清空全部（窄窗口只留图标）');
  const clearBlock = qml.slice(qml.indexOf('id: clearDoneBtn'), qml.indexOf('id: pauseAllBtn'));
  assert.ok(clearBlock.includes('Qt.rgba(root.danger.r'), '清空全部和删除记录同一个红底');
  assert.ok(clearBlock.includes('color: root.danger'), '图标和文字也用同一个红');
  assert.ok(!clearBlock.includes('root.muted'), '不再是灰色弱按钮');
  assert.ok(qml.includes('root.filterKey === "done" ? "清空已完成记录？" : "清空进行中任务？"'),
    '弹窗标题跟着当前栏走');
  assert.ok(qml.includes('id: clearDeleteCheck') && qml.includes('CheckBox'), '要有同时删除文件的勾选框');
  assert.ok(qml.includes('"同时删除已下载的音频和歌词文件"'));
  assert.ok(qml.includes('plugin.executeCommand("download.clearAll", { deleteFiles: deleteFiles, scope: scope })'),
    '确认后把当前栏和勾选状态一起传给后端');
  assert.ok(qml.includes('var scope = root.filterKey'), '清空范围就是当前激活的那个栏');
  assert.ok(qml.includes('visible: root.filterKey === "done"'), '进行中栏没有文件可删，勾选框只在已完成栏出现');
  assert.ok(qml.includes('enabled: root.visibleTasks.length > 0'), '当前栏空了按钮才禁用');
  assert.ok(qml.includes('onClearConfirmOpenChanged'), '每次打开复位勾选，避免误删');
});

test('队列超限时弹窗内也有提示且不能开始', () => {
  assert.ok(qml.includes('readonly property bool queueBlocked: !!(queuePrompt && queuePrompt.blocked)'));
  assert.ok(qml.includes('readonly property int queueLimit'), '上限值来自后端，不在前端写死');
  assert.ok(qml.includes('visible: root.queueBlocked'), '超限提示只在超限时出现');
  assert.ok(qml.includes('已禁止下载'), '弹窗要说明已禁止下载');
  assert.ok(qml.includes('enabled: !root.queueBlocked'), '超限时「开始下载」不能点');
  assert.ok(qml.includes('text: root.queueBlocked ? "无法下载" : "开始下载"'));
});

test('下载队列先弹确认窗，列出数量与曲目', () => {
  assert.ok(qml.includes('readonly property var queuePrompt: dataState.queuePrompt || null'), '弹窗数据来自 ui state');
  assert.ok(qml.includes('plugin.executeCommand("download.queue", {})'), '按钮只请求弹窗（不直接入队）');
  assert.ok(qml.includes('visible: !!root.queuePrompt'), '由插件状态控制显隐');
  assert.ok(qml.includes('"下载整个播放队列？"'), '弹窗标题');
  assert.ok(qml.includes('"共 " + root.pendingQueueTotal + " 首'), '显示总数量');
  assert.ok(qml.includes('model: root.pendingQueueTitles'), '列出曲目清单');
  assert.ok(qml.includes('同时只跑 1 个，避免接口被限流'), '说明串行下载');
  assert.ok(qml.includes('plugin.executeCommand("download.queue", { confirm: true })'), '确认后才真正入队');
  assert.ok(qml.includes('plugin.executeCommand("download.queue", { cancel: true })'), '取消要清掉待确认状态');
});

test('页面标题跟插件名同步', () => {
  assert.ok(qml.includes('text: "下载歌曲"'), '页面顶部标题改成「下载歌曲」');
  assert.ok(!qml.includes('音乐下载'), '界面里不再出现旧名字');
});

test('四个行内操作按钮都在右侧纵向排列', () => {
  const side = qml.indexOf('id: sideActions');
  const del = qml.indexOf('id: deleteBtn');
  assert.ok(side > 0, '右列要有 id');

  for (const id of ['pauseBtn', 'resumeBtn', 'retryBtn', 'cancelBtn']) {
    const at = qml.indexOf('id: ' + id);
    assert.ok(at > side, id + ' 要放在右列里');
    assert.ok(at < del, id + ' 要排在删除记录上面');
  }

  const textBlock = qml.slice(qml.indexOf('id: content'), side);
  for (const id of ['pauseBtn', 'resumeBtn', 'retryBtn', 'cancelBtn']) {
    assert.ok(!textBlock.includes('id: ' + id), '文字区里不该再有 ' + id);
  }
});

test('悬停高亮按 id 记在页面级，下载中不闪', () => {
  assert.ok(qml.includes('property string hoveredTaskId: ""'), '悬停状态要放在页面级');
  assert.ok(qml.includes('root.hoveredTaskId === row.task.id ?'), '行底色按 id 判断悬停');
  assert.ok(qml.includes('onHoveredChanged:'), 'HoverHandler 要把悬停写回页面');
  assert.ok(qml.includes('hoverClear.restart()') && qml.includes('hoverClear.stop()'),
    '离开时延迟清、重新进入时取消清，委托重建的那一下不闪');
  assert.ok(!qml.includes('color: rowHover.hovered ?'), '不能只依赖委托内的 hovered');
});

test('进度条不在文字块里，右列按钮对齐不被带偏', () => {

  const contentStart = qml.indexOf('id: content');
  const sideStart = qml.indexOf('id: sideActions');
  const contentBlock = qml.slice(contentStart, sideStart);
  assert.ok(!contentBlock.includes('root.progress(row.task)'), '文字块里不该再有进度条');
  assert.ok(qml.includes('root.progress(row.task)'), '进度还在，只是改成整行背景填充');
});

test('进行中列表滚动不会被刷新拉回头部', () => {

  assert.ok(qml.includes('ListModel { id: taskModel }'), '要有一个稳定的 ListModel');
  assert.ok(qml.includes('model: taskModel'), '列表挂在这个模型上');
  assert.ok(!qml.includes('model: root.visibleTasks'), '不能再直接把数组当 model');
  assert.ok(qml.includes('function syncTaskModel()'), '要有增量对齐函数');
  const sync = qml.slice(qml.indexOf('function syncTaskModel()'), qml.indexOf('onVisibleTasksChanged'));
  assert.ok(sync.includes('taskModel.remove(i)'), '没了的行删掉');
  assert.ok(sync.includes('taskModel.set(k, { task: row })'), '同一个位置只改字段，不重建');
  assert.ok(sync.includes('taskModel.move(at, k, 1)'), '顺序变了用 move（带 count）');
  assert.ok(sync.includes('taskModel.insert(k, { task: row })'), '新增的插进来');
  assert.ok(qml.includes('onVisibleTasksChanged: root.syncTaskModel()'), '数据一变就对齐');
  const onDone = qml.slice(qml.indexOf('Component.onCompleted: {'), qml.indexOf('function folderUrl'));
  assert.ok(onDone.includes('root.syncTaskModel()'), '首次显示也补齐');
  assert.ok(qml.includes('required property var task'), '委托从模型拿 task');
  assert.ok(qml.includes('reuseItems: true'), '继续复用委托');
});

test('整行进度填充按真实码率平滑追进度', () => {
  const fill = qml.slice(qml.indexOf('id: rowFill'), qml.indexOf('RowLayout {', qml.indexOf('id: rowFill')));
  assert.ok(fill.includes('property real targetWidth: parent.width * root.progress(row.task)'), '目标宽度单独算');
  assert.ok(fill.includes('property real fillVelocity'), '速度要按码率算出来');
  assert.ok(fill.includes('parent.width * rate / total * 1.15'), '铺满整行所需时间换算成每秒像素');
  assert.ok(fill.includes('Behavior on width'), '宽度要有 Behavior');
  assert.ok(fill.includes('SmoothedAnimation'), '用变速平滑动画，重设目标时不重新计时');
  assert.ok(fill.includes('velocity: rowFill.fillVelocity'), '速度跟着码率走');
  assert.ok(fill.includes('reversingMode: SmoothedAnimation.Immediate'), '反向直接到位，不演反向收缩');
  assert.ok(!/NumberAnimation\s*\{/.test(fill), '不再用固定时长的 NumberAnimation');
  assert.ok(!fill.includes('boundTaskId'), '不要二次绑定属性：会被 QML 判成重复赋值，整页直接白掉');
  assert.ok(fill.includes('fillTaskId: String(row.task.id)'), '只保留一次绑定的换歌标记');
  assert.ok(fill.includes('if (targetWidth < width) snapFill()'), '进度回退直接归位');
  assert.ok(fill.includes('Component.onCompleted: snapFill()'), '刚生出来直接对齐');
});

test('整行进度填充回到淡强调色', () => {
  const fill = qml.slice(qml.indexOf('id: rowFill'), qml.indexOf('RowLayout {', qml.indexOf('id: rowFill')));
  assert.ok(!qml.includes('progressTone'), '进度色不再单开绿色常量');
  assert.ok(fill.includes('color: Qt.rgba(root.accent.r, root.accent.g, root.accent.b,'), '填充回到强调色');
  assert.ok(fill.includes('root.dark ? 0.22 : 0.14'), '透明度：深色底略重、浅色底更淡');
  assert.ok(fill.includes('color: root.accent'), '前沿那道实色条就是强调色');
  assert.ok(fill.includes('visible: row.filling'), '填充只在「正在下载且有进度」的行出现');
});

test('未下载到的那一段不加色，保持行原本的底色', () => {
  const rowStart = qml.indexOf('id: row');
  const rowBlock = qml.slice(rowStart, rowStart + 2600);
  assert.ok(rowBlock.includes('readonly property bool filling: !row.ended && root.progress(row.task) > 0'),
    '行自己要知道是不是正在填充');
  assert.ok(rowBlock.includes('color: row.filling ? "transparent"'), '填充中的行底色保持透明，未下载段不上色');
  const fill = qml.slice(qml.indexOf('id: rowFill'), qml.indexOf('RowLayout {', qml.indexOf('id: rowFill')));
  assert.ok(fill.includes('root.hoveredTaskId === row.task.id'), '悬停反馈改落在填充上');
  assert.ok(fill.includes('root.dark ? 0.30 : 0.22'), '悬停时填充加深一档');
});

test('ListModel.move 必须传 count', () => {

  assert.ok(qml.includes('taskModel.move(at, k, 1)'), 'move 要带第三个参数 count');
  assert.ok(!/taskModel\.move\([^)]*\)/.test(qml.replace('taskModel.move(at, k, 1)', '')), '没有漏传 count 的 move');
});

test('下载歌词勾选框：勾没勾都是歌词图标，只换颜色', () => {
  const at = qml.indexOf('id: lyricsCheck');
  const block = qml.slice(at, qml.indexOf('onClicked: root.setSetting({ downloadLyrics: checked })', at));
  assert.ok((block.match(/height: 1\.6/g) || []).length === 3, '歌词图标是三行字纹');
  assert.ok(block.includes('text: "A"'), '右下角带一个大写 A，像字幕图标');
  assert.ok(block.includes('font.bold: true'), '那个 A 要加粗，小尺寸下才看得清');
  assert.equal((block.match(/lyricsCheck\.checked \? root\.accent : root\.muted/g) || []).length, 4,
    '三行线加那个 A 都跟着勾选状态换色');
  assert.ok(!block.includes('name: "check"'), '激活状态也用歌词图标，不再换对勾');
});

test('记录行按钮文字视觉居中：往上提 1px', () => {

  const lifts = (qml.match(/transform: Translate \{ y: -1 \}/g) || []).length;
  assert.equal(lifts, 6, '暂停 / 继续下载 / 重试 / 取消下载 / 播放文件 / 删除记录 六颗都要提');
  for (const id of ['pauseBtn', 'resumeBtn', 'retryBtn', 'cancelBtn', 'playBtn', 'deleteBtn']) {
    const at = qml.indexOf('id: ' + id);
    const content = qml.slice(at, qml.indexOf('onClicked', at));
    assert.ok(content.includes('text: ' + id + '.text'), id + ' 的文字在内容里');
    assert.ok(content.includes('transform: Translate { y: -1 }'), id + ' 的文字要提 1px');
  }
});

test('缩窄后只剩图标的按钮带功能悬停提示', () => {
  assert.ok(qml.includes('component IconHint: ToolTip {'), '要有一个共用的图标提示组件');

  assert.ok(qml.includes('visible: parent && parent.hovered && String(parent.text || "").length === 0'),
    '按「文字为空 + 悬停」决定是否弹');
  assert.ok(qml.includes('delay: 320'), '停一下再弹');
  const hints = (qml.match(/IconHint \{ label:/g) || []).length;
  assert.equal(hints, 14, '十四个会缩成图标的按钮都要有：顶栏 8 个 + 记录行 6 个');
  for (const label of ['下载当前播放的歌曲', '把播放队列全部加入下载', '同时下载歌词，写成同名 .lrc',
    '在资源管理器里打开下载目录', '清空当前这一栏的下载记录', '暂停所有进行中的下载', '继续所有已暂停的下载',
    '暂停这条下载', '继续下载这条', '重新下载这条', '取消这条下载', '播放已下载的文件', '删除这条记录']) {
    assert.ok(qml.includes(label), '缺提示文案：' + label);
  }

  assert.ok(qml.includes('IconHint { label: root.directoryLocked ? root.directoryLockedText'),
    '目录按钮的提示要优先说明为什么不能改');
  assert.ok(qml.includes('root.dataState.directoryReady ? "更换下载目录" : "选择下载目录"'),
    '没在下载时提示跟着「更换 / 选择」走');
});

test('记录行高度写死，状态切换不抽动', () => {

  assert.ok(qml.includes('readonly property int rowHeight: 68'), '行高要是一个常量');
  assert.ok(qml.includes('height: root.rowHeight'), '委托直接用这个常量，不再按内容算');
  assert.ok(qml.includes('Layout.preferredHeight: root.rowTextHeight'), '文字块高度固定');

  assert.ok(!qml.includes('rowActionsHeight'), '右列高度交给内容自己算，整组居中');
  assert.ok(qml.includes('Layout.preferredHeight: 18') && qml.includes('Layout.preferredHeight: 20'),
    '文件名行和状态行各自定高');
  assert.ok(!qml.includes('height: body.implicitHeight'), '不再让内容决定行高');
});

test('下载进度用整行背景填充，不再单占一条细线', () => {
  const fillAt = qml.indexOf('id: rowFill');
  assert.ok(fillAt > 0, '要有整行填充这一层');
  const fill = qml.slice(fillAt, qml.indexOf('id: body'));
  assert.ok(fill.includes('property real targetWidth: parent.width * root.progress(row.task)'),
    '宽度按百分比铺满整行');
  assert.ok(fill.includes('anchors.top: parent.top') && fill.includes('anchors.bottom: parent.bottom'),
    '上下贴满整行高度');
  assert.ok(fill.includes('visible: row.filling'), '只有进行中、有进度才有填充');
  assert.ok(fill.includes('z: -1'), '垫在文字和按钮下面，不挡内容');
  assert.ok(fill.includes('radius: root.radius'), '跟行同样的圆角');

  assert.ok(!qml.includes('anchors.bottomMargin: 4'), '行底不再留进度条的位置');
  assert.ok(!qml.includes('height: 3\n                        radius: 2'), '不再画 3px 细条');
});

test('记录行按钮圆角统一，行内不再有打开位置', () => {
  assert.ok(qml.includes('readonly property int radiusCompact: 6'), '记录行按钮单独一个 6 的圆角');
  assert.equal((qml.match(/radius: root\.radiusCompact/g) || []).length, 6,
    '暂停/继续/重试/取消/播放文件/删除记录六颗都用它（删除记录以前是 8，混在 22 高的胶囊里偏圆）');
  assert.ok(!qml.includes('打开位置'), '记录行里的打开位置已去除');
  assert.ok(!qml.includes('reveal'), '不再走包内 reveal.exe，界面里不该留残留');
});

test('右列按钮等宽等高、文字居中，继续/取消都带「下载」', () => {
  assert.ok(qml.includes('readonly property int rowButtonHeight: 22'), '按钮统一高度');
  assert.ok(qml.includes('readonly property int rowButtonWidth: narrow ? 32 : 96'), '按钮统一宽度');
  const ids = ['resumeBtn', 'cancelBtn', 'playBtn', 'deleteBtn'];
  for (const id of ids) {
    const at = qml.indexOf('id: ' + id);
    assert.ok(at > 0, '找不到 ' + id);
    const next = qml.indexOf('Button {', at);
    const block = qml.slice(at, next < 0 ? undefined : next);
    assert.ok(block.includes('Layout.preferredWidth: root.rowButtonWidth'), id + ' 要用统一宽度');
    assert.ok(block.includes('Layout.preferredHeight: root.rowButtonHeight'), id + ' 要用统一高度');

    const content = block.slice(block.indexOf('contentItem: RowLayout {'));
    const item = content.slice(0, content.indexOf('onClicked'));
    assert.equal((item.match(/Item \{ Layout\.fillWidth: true \}/g) || []).length, 2,
      id + ' 内容两侧要各有一个占位，否则靠左排');
  }
  assert.ok(qml.includes('root.narrow ? "" : "继续下载"'), '继续按钮改名继续下载');
  assert.ok(qml.includes('root.narrow ? "" : "取消下载"'), '取消按钮改名取消下载');

  assert.ok(qml.includes('spacing: 8'), '两颗按钮之间 8，留白才能整除');
  const actionsAt = qml.indexOf('id: sideActions');
  const actions = qml.slice(actionsAt, qml.indexOf('id: pauseBtn', actionsAt));
  assert.ok(!actions.includes('Layout.preferredHeight'), '右列高度不写死，按可见按钮算');
});

test('已完成行在音质标签右边挂「有歌词」', () => {
  const qualityAt = qml.indexOf('text: row.task.qualityLabel || "未知"');
  const lyricAt = qml.indexOf('id: lyricTagBox');
  const speedAt = qml.indexOf('root.speed(row.task.bytesPerSecond)');
  assert.ok(qualityAt > 0 && lyricAt > qualityAt, '标签在音质标签右边');
  assert.ok(speedAt > lyricAt, '排在速度前面');
  const block = qml.slice(lyricAt, speedAt);
  assert.ok(block.includes('visible: row.ended && !!row.task.hasLyric'), '只有已完成且落过歌词才显示');
  assert.ok(block.includes('text: "有歌词"'));
  assert.ok(block.includes('root.tagFill(root.lyricTone)') && block.includes('root.tagEdge(root.lyricTone)'));
  assert.ok(qml.includes('readonly property color lyricTone:'), '单独一个绿色，不跟档位色混');
});

test('删除文件时连同音频旁的同名歌词一起删', () => {
  const at = entry.indexOf('function removeTask(args)');
  assert.ok(at > 0, '找不到 removeTask');
  const block = entry.slice(at, entry.indexOf('function clearCompleted'));
  assert.ok(block.includes('lyricPathOf(path)'), '要算出同名 .lrc');
  assert.ok(block.includes('dropFile(lyricPath, target, misses)'), '删完音频接着删歌词');

  assert.ok(entry.includes('deleteFile: deleteFiles'), '清空全部走同一条删除路径');
});

test('删文件不只看记录里那一条路径，漏删要报出来', () => {
  const at = entry.indexOf('function removeTask(args)');
  const block = entry.slice(at, entry.indexOf('function clearCompleted'));

  assert.ok(block.includes('snapshot.target ? String(snapshot.target.path') ||
    block.includes("snapshot && snapshot.target ? String(snapshot.target.path"),
    '原始目标路径也要一起删');
  assert.ok(entry.includes('if (directoryRef && directoryRef.grantId)'),
    '删除引用优先用当前目录授权，别拿记录里可能失效的 revision');
  assert.ok(entry.includes('misses.push(rel)'), '删不掉要记下来，不能像以前一样把错误吞掉');
  assert.ok(!block.includes('.catch(function () { return null; })'), '删除不再用空 catch 兜掉失败');

  assert.ok(block.includes('return found ? dropFile(lyricPath, target, misses) : false;'));
});

test('清空全部时把重复副本一起扫掉', () => {
  assert.ok(entry.includes('function sweepDuplicates(audioPaths, misses)'), '要有按主干对齐的副本清理');
  const at = entry.indexOf('function sweepDuplicates');
  const block = entry.slice(at, entry.indexOf('function saveLyricsSidecar'));
  assert.ok(block.includes('/^(.*\\S)\\s*\\((\\d+)\\)$/'), '认「歌名 (1)」这种宿主自动改名');
  assert.ok(block.includes("ext !== String(base.ext || '').toLowerCase() && ext !== '.lrc'"),
    '只删同一首歌的音频后缀和 .lrc，别把别的带 (1) 的歌删了');
  assert.ok(block.includes('function splitPath(path)') || entry.includes('function splitPath(path)'), '按目录/主干/后缀拆');
  assert.ok(entry.includes('sweepDuplicates(clearedPaths, fileMisses)'),
    '清空全部收尾时扫一遍副本');
  assert.ok(entry.includes('deletedDuplicates: swept'), '删了几个副本要报出来');
  assert.ok(entry.includes('function activeFilePaths()') &&
    entry.includes('if (busy[info.folder.toLowerCase()'), '还在下载的那条占着的主干不能一起扫');
});

test('已完成记录可以交给宿主播放本地文件', () => {

  const playAt = qml.indexOf('id: playBtn');
  const deleteAt = qml.indexOf('id: deleteBtn');
  assert.ok(playAt > 0 && deleteAt > playAt, '播放文件在取消之后、删除记录之前');
  const block = qml.slice(playAt, deleteAt);
  assert.ok(block.includes('visible: row.primary === "play"'),
    '只有已完成、有文件、宿主支持时主按钮位才会轮到「播放文件」（primaryOf 里判断）');
  assert.ok(block.includes('root.playTask(row.task.id)'), '点了走 download.play');
  assert.ok(qml.includes('plugin.executeCommand("download.play", { id: id })'), '页面有这个命令调用');

  assert.ok(entry.includes("ctx.registerCommand('download.play'"), '注册了 download.play 命令');
  assert.ok(entry.includes('ctx.files.openMedia('), '本地文件用 openMedia 拿 loopback 地址');
  assert.ok(entry.includes('registerResolver('), '注册音源解析器把地址交回宿主');
  assert.ok(entry.includes("ctx.playlist.replace('files', '本地文件'"), '入队一首单曲让宿主开播');
  assert.ok(entry.includes('canPlayFile: canPlayLocalFile()'), '界面要知道宿主支不支持');

  assert.ok(entry.includes("{ lifetime: 'scope' }"), '媒体租约要按 scope 存活，不能跟当前曲目一起过期');
  assert.ok(entry.includes('function leaseUrl('), 'lease.url 是 QUrl，要统一转成地址字符串');

  assert.ok(entry.includes("const SOURCE_KIND = 'downloaded'"), '自定义来源不用宿主可能自留的名字');
  assert.ok(entry.includes('data: { kdhTaskId: id, v: 1 }'), '曲目带上自己的任务 id 作为解析凭据');
  assert.ok(entry.includes('function taskIdCandidates('), '解析时列出曲目 id 的多种可能写法');
  assert.ok(entry.includes('lastPlayedId'), '宿主改写身份时用最近播放的记录兜底');

  const changeAt = qml.indexOf('id: dirBtn');
  const openAt = qml.indexOf('id: openDirBtn');
  assert.ok(changeAt > 0 && openAt > changeAt, '更换目录在打开目录左边');

  assert.ok(qml.includes('DropArea {'), '插件页接住拖入的文件');
  assert.ok(qml.includes('function audioPathFromUrls('), '只认本地音频文件');
  assert.ok(qml.includes('"download.playPath"'), '拖放后交给后端播放');
  assert.ok(entry.includes("ctx.registerCommand('download.playPath'"), '后端注册了拖入播放命令');
  assert.ok(entry.includes('function droppedFileRef('), '拖入路径要换算成授权目录下的文件引用');

  assert.ok(entry.includes('function stableId('), '路径要压成合法曲目 id');
  assert.ok(!entry.includes("const id = 'drop:' + normalizePath(path)"), '不能把路径原样塞进 id');
  assert.ok(entry.includes('function ensureMediaLease('), '解析时租约过期要能重开一次');
});

test('记录行行首带圆角专辑封面，没封面用宿主音符占位', () => {
  const at = qml.indexOf('id: coverBox');
  assert.ok(at > 0, '行里要有封面块');
  const block = qml.slice(at, qml.indexOf('id: content', at));
  assert.ok(at < qml.indexOf('id: content', at), '封面是行里第一块，排在文字区前面');
  assert.ok(block.includes('Layout.preferredWidth: root.coverEdge'), '封面尺寸走统一常量');
  assert.ok(block.includes('radius: root.coverRadius'), '占位底和遮罩都用同一个圆角');
  assert.ok(block.includes('fillMode: Image.PreserveAspectCrop'), '方图取中间铺满，不拉变形也不留白边');
  assert.ok(block.includes('source: String(row.task.cover || "")'), '封面地址来自这一行的任务');
  assert.ok(block.includes('maskSource: coverMask'), '用遮罩把方图切成圆角（clip 只切矩形）');
  assert.ok(block.includes('name: "music"'), '没封面就显示宿主自带的音符占位');
  assert.ok(block.includes('visible: coverImage.status !== Image.Ready'), '占位符在有图时让位');
  assert.ok(!block.includes('visible: row.ended'), '进行中和已完成都要显示封面');
});

test('封面高度跟文字块对齐、圆角跟行一致', () => {
  assert.ok(qml.includes('readonly property int coverEdge: 44'), '68 - 44 = 24，上下各 12，正好齐平文字块');
  assert.ok(qml.includes('readonly property int coverRadius: radius'));
  assert.ok(qml.includes('import QtQuick.Effects'), '圆角遮罩要用 MultiEffect');
});

test('右侧主按钮换人时先停一拍再换，暂停 / 完成都不闪', () => {

  assert.ok(qml.includes('function primaryOf(task)'), '要有一个统一的「这会儿该显示哪颗」的判断');
  const fnAt = qml.indexOf('function primaryOf(task)');
  const fn = qml.slice(fnAt, qml.indexOf('function noteTaskSwaps', fnAt));
  for (const label of ['"retry"', '"play"', '"resume"', '"pause"']) {
    assert.ok(fn.includes('return ' + label) || fn.includes('return ' + label.replace('"', '"')), '缺分支 ' + label);
  }
  assert.ok(fn.includes('task.hasFile && root.canPlayFile'), '没文件不出播放文件');
  assert.ok(fn.includes('if (task.canResume || state === "paused") return "resume"'),
    '暂停态必须是「继续下载」，这是暂停后按钮不能消失的关键');

  assert.ok(qml.includes('property string swapTaskId: ""'));
  assert.ok(qml.includes('property string swapPrevPrimary: ""'));
  assert.ok(qml.includes('property bool swapPrevEnded: false'));
  assert.ok(qml.includes('function noteTaskSwaps()'));
  assert.ok(qml.includes('if (changedId === "" && was && String(was.primary) !== String(primary))'),
    '按「主按钮换人」判，不按状态字符串判');
  assert.ok(qml.includes('onTasksChanged: root.noteTaskSwaps()'));
  assert.ok(qml.includes('interval: 360'));

  assert.ok(qml.includes('readonly property bool swapping: root.swapTaskId === String(task.id)'));
  assert.ok(qml.includes('readonly property string primary: row.swapping ? root.swapPrevPrimary : root.primaryOf(row.task)'));
  assert.ok(qml.includes('readonly property bool settledEnded: row.swapping ? root.swapPrevEnded : row.ended'));

  const expect = [
    ['pauseBtn', 'resumeBtn', 'visible: row.primary === "pause"'],
    ['resumeBtn', 'retryBtn', 'visible: row.primary === "resume"'],
    ['retryBtn', 'cancelBtn', 'visible: row.primary === "retry"'],
    ['playBtn', 'deleteBtn', 'visible: row.primary === "play"'],
  ];
  for (const [id, nextId, line] of expect) {
    const at = qml.indexOf('id: ' + id);
    const block = qml.slice(at, qml.indexOf('id: ' + nextId, at));
    assert.ok(block.includes(line), id + ' 要按 primary 显示');
    assert.ok(block.includes('enabled: !row.swapping'), id + ' 冻结期间禁点');
    assert.ok(block.includes('opacity: enabled ? 1 : 0.45'), id + ' 禁用要有看得见的弱化');
  }
  const cancelAt = qml.indexOf('id: cancelBtn');
  const cancel = qml.slice(cancelAt, qml.indexOf('id: playBtn', cancelAt));
  assert.ok(cancel.includes('visible: !row.settledEnded'), '取消下载跟着「上一刻是否结束」走');
  const delAt = qml.indexOf('id: deleteBtn');
  const del = qml.slice(delAt, qml.indexOf('onClicked', delAt));
  assert.ok(del.includes('visible: row.settledEnded'), '删除记录跟播放文件同一时刻换');
  assert.ok(!qml.includes('justFinishedId'), '旧的「只处理已完成」那套要彻底拿掉');
});

test('按钮禁用时鼠标不给手型', () => {
  assert.ok(qml.includes('parent && parent.enabled === false ? Qt.ArrowCursor : Qt.PointingHandCursor'));
});

test('强调色按钮统一「淡强调色底 + 强调色字」，不再铺满强调色算字色', () => {
  assert.ok(!qml.includes('onAccent'), '整页不再有压在满色强调底上的字色');
  assert.ok(!qml.includes('accentLuma'), '也不再算强调色亮度');
  const soft = 'Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.14)';
  ['downloadCurrentBtn', 'tabActiveBtn', 'tabDoneBtn', 'pauseBtn', 'resumeBtn', 'retryBtn', 'playBtn', 'confirmQueueBtn'].forEach((id) => {
    const start = qml.indexOf('id: ' + id);
    assert.ok(start > 0, id + ' 要在页面里');
    const body = qml.slice(start, start + 2600);
    assert.ok(body.includes(soft), id + ' 用淡强调色底');
    assert.ok(/border\.color:[^\n]*root\.accent/.test(body), id + ' 描边走强调色');
    assert.ok(/color: root\.accent|\? root\.accent/.test(body), id + ' 字用强调色');
  });
  assert.ok(qml.includes('selectionColor: Qt.rgba(root.accent.r, root.accent.g, root.accent.b, 0.28)'),
    '输入框选中也是淡强调色，字走 ink');
  assert.ok(qml.includes('selectedTextColor: root.ink'));
});

test('失败的下载留在「进行中」，不跟着跑进「已完成」', () => {
  assert.ok(qml.includes('function isDone(state)'), '要有「算已完成」的判定');
  const done = qml.slice(qml.indexOf('function isDone(state)'), qml.indexOf('readonly property int activeCount'));
  assert.ok(done.includes('["completed", "canceled", "interrupted"].indexOf'), '完成/取消/中断才算完成');
  assert.ok(!done.includes('"failed"'), '失败不算完成');
  const visible = qml.slice(qml.indexOf('readonly property var visibleTasks'), qml.indexOf('function primaryOf'));
  assert.ok(visible.includes('var ended = root.isDone(task.state)'), '两个栏按 isDone 分，不按 isTerminal');
  assert.ok(!visible.includes('isTerminal'), '列表归属不能再按 isTerminal 走');
  const active = qml.slice(qml.indexOf('readonly property int activeCount'), qml.indexOf('readonly property int doneCount'));
  assert.ok(active.includes('!root.isDone('), '进行中计数含失败');
});

test('行内按钮叫「暂停下载」', () => {
  const at = qml.indexOf('id: pauseBtn');
  const block = qml.slice(at, qml.indexOf('onClicked', at));
  assert.ok(block.includes('text: root.narrow ? "" : "暂停下载"'), '按钮文字是暂停下载');
  assert.ok(!block.includes('"暂停"'), '不再只写暂停');
  assert.ok(block.includes('IconHint { label: "暂停这条下载" }'), '悬停提示仍是暂停这条下载');
});

test('有歌曲在下载时锁住下载目录', () => {

  assert.ok(qml.includes('readonly property bool directoryLocked: Number(dataState.activeCount || 0) > 0'),
    '进行中数量大于 0 就算锁定');
  assert.ok(qml.includes('readOnly: root.directoryLocked'), '路径框在下载中只读');
  assert.ok(qml.includes('cursorShape: Qt.ForbiddenCursor'), '锁定时鼠标给不可点的手型');
  assert.ok(qml.includes('if (root.directoryLocked) {'), '点「更换目录」先判锁定');
  assert.ok(qml.includes('plugin.toast.warning(root.directoryLockedText)'), '锁定时把原因提示出来');

  assert.ok(entry.includes("const DIRECTORY_LOCKED_TEXT = '有歌曲下载进行中，无法修改下载目录，请等待下载完成或清空全部';"),
    '提示文案固定成一句');
  assert.ok(entry.includes('function directoryLockedResult()'), '后端有一个统一的锁定判定');
  assert.ok(entry.includes('const locked = directoryLockedResult();'),
    '粘贴路径和后端命令都要先过这道判定');
  assert.ok(entry.includes('return locked || chooseDirectory();'), '换目录命令在锁定时不再弹目录选择器');
});
