# Was the original modification time saved?

[LocalSend #3991](https://github.com/localsend/localsend/pull/3991) · [Protocol §4.1](https://github.com/localsend/protocol#41-preparation-metadata-only) · [Recorded inputs and results](localsend-3991.json) · [中文](#中文)

Run the commands from the repository root with Python 3.11 or newer. Offline replay needs no browser, packages or service.

## Three engines, three systems

[Paired native run](https://github.com/zaki-zzz/MtimeScope/actions/runs/52878233884) · [File digests](native/manifest.json) · [Why one second went missing](native/PICKER.md) · [Test plan](../SPEC.md)

~~~sh
python -IB tests/native/replay.py
~~~

| Environment | Original page, exact on disk | Patched page, exact on disk | Patched request matched disk | Content matched |
|---|---:|---:|---:|---:|
| [Linux x86-64](native/Linux.json) | 0/18 | 18/18 | 18/18 | 36/36 |
| [macOS arm64](native/Darwin.json) | 0/18 | 18/18 | 18/18 | 36/36 |
| [Windows x64](native/Windows.json) | 0/18 | 17/18 | 18/18 | 36/36 |

Run `python -IB tests/native/replay.py tests/native/Windows-local.json` for a separate Windows check with the saved receiver from the original study. It also measured 0/18, 17/18, 18/18 and 36/36. Each row uses Chromium, Firefox and WebKit with two emulated zones and three fixed inputs per arm. The input and scope details are below. The same two pages and Rust receiver source were used throughout.

**Where a second was lost.** Each Windows run had one patched WebKit upload in which the picker file reached the wire one second early. Its saved time matched the request exactly. The event listener's separate read of `File.lastModified` also differed from the patched page's request in 1/6 picker trials on the runner and 2/6 locally. The [isolated test](native/PICKER.md) reproduces variable reads on both Windows systems without any server.

**Attempt history.** The [initial experiment](https://github.com/zaki-zzz/MtimeScope/actions/runs/52876181725) finished on macOS and was stopped during Linux setup. The [first Windows run](https://github.com/zaki-zzz/MtimeScope/actions/runs/52877119584) lost [three picker trials](native/attempts/52877119584-Windows.json). Waiting for change and upload events still left [four missing trials](native/attempts/52877584860-Windows.json) in the [next Windows job](https://github.com/zaki-zzz/MtimeScope/actions/runs/52877584860) and [four locally](native/attempts/local-Windows.json). The superseded macOS job was cancelled while queued. The collector then retained one-second picker discrepancies to observe the full path. Every discrepancy from the source still counts as a miss. Replay rejects all three incomplete Windows series. The table contains one complete workflow, with no substitutions from other runs.

**Live measurement.** The manual [native workflow](../.github/workflows/native.yml) checks out the pinned LocalSend fork in a disposable directory. [trial.py](native/trial.py) checks both page digests, prepares a loopback-only receiver and builds the locked Rust example. [send.cjs](native/send.cjs) uses Playwright 1.66.1. Replay checks the archived bytes against a manifest in this repository. Use the Actions run to check provenance. The archive has integer nanoseconds, so parse it with an integer-preserving reader. The earlier two-browser Windows study follows.

## 三系统复测

运行 `python -IB tests/native/replay.py` 离线复算表中三组记录。每组固定 Chromium、Firefox、WebKit，分别模拟香港和纽约时区。Linux 和 macOS 从 0/18 提升到 18/18，Windows 从 0/18 提升到 17/18。三个系统均有 36/36 份内容匹配，补丁请求中的 18/18 个时间都准确落盘。

本机留存的接收程序另测一轮，结果同表中的 Windows 行。两轮 Windows 都有一份由 WebKit 选择的文件在请求中已经提前一秒。页面选择事件的独立读数与补丁发出的值也有不同。云端 6 次里有 1 次，本机 6 次里有 2 次。[空白页独立实验](native/PICKER.md)在两台机器上都复现了同一对象的读数变化。

首轮 Windows 有三组文件选择测试没有完成，增加事件等待后云端和本机仍各缺四组。之后保留偏差继续测到落盘，按原始时间严格计分。失败记录与取消的任务见上方链接。表中三行来自同一次云端工作流。下方另列较早的 Chrome 和 Edge 对照。

## Original Windows series


~~~sh
python -IB tests/replay_3991.py
~~~

| Upload page | Valid time sent | Original time on NTFS | Content matched |
|---|---:|---:|---:|
| [Original](https://github.com/localsend/localsend/blob/c9c3e3fc01fbf96a835838b067a30f51787344bc/packages/core/assets/web/upload.html) | 0/12 | 0/12 | 12/12 |
| [PR version](https://github.com/localsend/localsend/blob/681c62b0f9dc31be67fce1fe1a46b542520b715a/packages/core/assets/web/upload.html) | 12/12 | 12/12 | 12/12 |

The first run used Chrome 159 and Edge 159 with Hong Kong and New York time zones emulated in each browser. Each page selected a ten-byte file and handled a scripted drop of two one-byte files. The three timestamps test whole seconds, a .123-second fraction and Unix time zero. Each browser and zone used both pages with alternating order. These are repeated controlled observations on one Windows PC.

Both pages used the same Rust v2 server from the PR, bound to loopback in a temporary checkout. A fixture supplied the accept decision and chose `FileUploadTarget::Path`. LocalSend wrote the files. Python read the destination time in nanoseconds and hashed its contents. The fixture excludes Flutter, TLS, device discovery and physical network transfers. AI tools assisted development and testing.

Each JSON row contains the files in one prepare request, the HTTP status of prepare followed by each upload, and independent observations at the receiver and on disk. Decimal strings avoid floating-point loss for nanoseconds. Page hashes use LF line endings. The control disk times fell within two seconds of the transfer window. The patched times equal the input milliseconds multiplied by one million.

**What this caught in MtimeScope.** The old sample put `modified` directly on each file. Both validators missed all 12 valid nested fields. They now read `files[id].metadata.modified`. The existing `preservedCount` counts valid request timestamps. It requires a real calendar date, hours through seconds and an explicit zone. The precision of the browser timeline is milliseconds. Only the separate disk observation can demonstrate what the receiver saved.

## 中文

在仓库根目录运行上面的命令，即可用 Python 标准库离线复算第一轮存档。每个请求保留文件字段、准备和上传的 HTTP 状态、接收端读到的时间、NTFS 落盘时间与内容摘要。脚本会检查两版页面、两种浏览器、两种模拟时区和全部文件是否齐全。

Chrome 和 Edge 各在香港、纽约时区下测试两版网页。每组先选择一个文件，再用脚本拖入两个文件，覆盖整秒、123 毫秒和 Unix 纪元。两版共用限制在本机回环的 Rust v2 接收端。测试程序负责接受文件和选择路径，文件与修改时间由 LocalSend 自行写入。旧版 12 份文件都来自传输时段，补丁版 12 份都保留了输入时间。两版的内容校验全部通过。

旧样例把 `modified` 放在文件顶层，导致两套检查器都漏掉了 12 份有效时间。现在按协议读取 `files[id].metadata.modified`。请求检查只统计携带有效时间的文件，实际落盘另行核验。开发与测试使用了 AI 辅助。测试限于同一台 Windows 电脑，未覆盖 Flutter 界面、TLS、设备发现或实体机间传输。
