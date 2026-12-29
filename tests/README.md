# Was the original modification time saved?

[LocalSend #3991](https://github.com/localsend/localsend/pull/3991) · [Protocol §4.1](https://github.com/localsend/protocol#41-preparation-metadata-only) · [Recorded inputs and results](localsend-3991.json) · [中文](#中文)

Run this command from the repository root with Python 3.11 or newer. It checks the stored observations offline. It needs no browser, packages or service.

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
