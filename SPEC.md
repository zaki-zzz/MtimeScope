# MtimeScope · LocalSend native comparison

[Upstream #3991](https://github.com/localsend/localsend/pull/3991) adds modified times to the web uploader. The upstream request test and [Windows replay](tests/README.md) cover different boundaries. This test checks how far those times travel on two additional operating systems.

1. Pin the parent and patch by commit and LF page digest. Use one build of the patched Rust core for both pages on each host. Replace both wildcard binds with loopback and supply an accept/path handler. Only LocalSend writes the received bytes and times.
2. On Linux and macOS cross Chromium, Firefox and WebKit with Hong Kong and New York emulated time zones. Alternate arm order by browser/zone pair. Use one file picker and a scripted two-file drop per page. Use exactly the [Windows inputs](tests/README.md). Retain failures. A failed browser setup or lost observation cannot count as a passing pair.
3. Check HTTP, browser input, transmitted and decoded metadata, bytes, SHA-256 and file time separately. Each system needs all 12 page trials. Expect 0/18 original and 18/18 patched exact file times per host and 36/36 intact payloads. Original times must fall within two seconds of the transfer window. Compare integer nanoseconds to input milliseconds × 1,000,000. No rounding.
4. Publish counts only with the run link and a standard-library replay under three minutes from a clean checkout. Every major change and public comparison must document prior work, a paired measurement and a replay command. Show setup failures separately. No claims about other devices, the Flutter app, network resilience or upstream acceptance.

### Extension before collecting the matched Windows series

Repeat the full three-engine matrix on a Windows hosted runner and separately on the existing Windows control binary. Use the same targets per host. Normalize Cargo.lock CRLF to LF for cross-host comparison. Keep the historical Chrome and Edge series separate. A hosted comparison must use a single workflow revision and run ID across all hosts. Any setup retries remain visible in the run history.

### Diagnostic extension after a failed Windows series

In the first Windows runner series, three WebKit picker trials failed before a disk observation was saved. An independent local input-only probe then returned the original second or one second earlier for the same on-disk time. A capture listener reads the file separately from the uploader. Measure both reads independently through the capture event and wire timestamp. Keep the same fixtures, order, exact equality criterion and target of 18/18. Preserve a one-second discrepancy as a miss. Validate whether the receiver reproduces the actual wire value separately. A complete dataset can miss the target.

### Isolated Windows check

After observing different capture and wire values, remove LocalSend. In a blank page select each of two fixed timestamps once per engine. For each selection read the same file object 256 times synchronously. Also read a constructed File with the same explicit time. Keep every observation and verify the on-disk nanoseconds on both sides of the read. Report the distinct values and adjacent changes. These reads characterize one selection each.

## 中文

上游回归测试检查请求字段，已有的 Windows 记录覆盖了接收端落盘。新增实验把同一套输入带到 Linux 和 macOS。两版页面共用同一份只监听回环地址的 Rust 接收端。分别核对三种浏览器引擎、两个模拟时区下的请求、接收端解码、内容和修改时间。每个系统预期旧版保留 0/18，补丁版保留 18/18，内容一致 36/36。保留所有失败记录，缺项时不报告通过。每项重大改动和公开对比都要列出已有工作、配对测量和三分钟内能离线复算的命令。结论限于测试环境。

补测计划增加 Windows 云端新构建和本机留存的对照程序，各跑相同的三引擎组合。跨系统比较前统一依赖锁文件的换行符。云端三组来自同一次工作流、同一提交。旧的 Chrome 和 Edge 测试单独报告。

Windows 首轮有三组 WebKit 文件选择测试失败。本机空白页也出现提前一秒的读数。新增诊断记录分别核对选择事件和上传请求，两次读取可能不同。仍按原始文件时间精确比较，提前一秒计为未保留。另计接收端是否准确保存了请求里的时间。数据齐全与达到 18/18 目标分开报告。

独立验证只保留空白页和文件选择框。每个引擎各选一次整秒和带毫秒的文件，连续读取同一对象 256 次，和手工构造的文件作对照。保留所有读数，报告不同取值及相邻切换次数。
