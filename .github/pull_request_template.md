<!--
想改代码的话，请先开 issue 谈好再提 PR（见 CONTRIBUTING.md）。
Before changing code, open an issue and agree on the change before opening a PR (see the English section of CONTRIBUTING.md).
安全问题请走私密漏洞报告，不要在 PR 里写出细节（见 SECURITY.md）。
Use private vulnerability reporting for security issues. Please do not put the details in a PR (see the English section of SECURITY.md).
-->

## 改了什么 / What changed?



## 为什么改 / Why make this change?

关联的 issue / Related issue: #

## 怎么验证的 / How did you verify it?

<!-- 跑了哪些测试；改了界面的附截图；改了和模型服务打交道的部分，写明实际用哪家服务、哪个模型试过，只在模拟服务上试过的也写明
List the tests you ran. For UI changes, attach a screenshot. For model-provider changes, name the provider and model you actually tested. Say if you used only a mock service. -->



## 自查 / Checklist

- [ ] `npm run typecheck` 和 `npm test` 都通过 / Both `npm run typecheck` and `npm test` pass.
- [ ] 没有 API Key、登录令牌或个人信息（测试里像密钥的字符串拆成两段写） / No API keys, sign-in tokens, or personal information are included. Test strings that look like keys are constructed from two parts.
- [ ] 用户看得到的变化写进了 README（CHANGELOG 和修订号不用改） / User-visible changes are documented in the README. No change to the CHANGELOG or revision number is needed.
