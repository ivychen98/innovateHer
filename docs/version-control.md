# 版本管理与回滚

## 建仓基线

仓库名建议：`innovateHer`；可见性：Private；默认分支：`main`。

初始提交只包含项目说明、忽略规则和本文，不包含 PRD 或网页实现。成功推送后，为该提交建立 `baseline-before-prd` 标签。

## 日常修改

1. 从最新 `main` 建立任务分支，例如 `docs/prd-draft`、`feat/support-cards` 或 `fix/card-layout`。
2. 每完成一项可说明的修改，检查 `git diff`，按文件暂存，并提交清晰的说明。
3. 推送分支到 GitHub；检查修改和适用的构建、测试结果后合并到 `main`。
4. 可演示的重要版本建立标签，例如 `mvp-demo-v1`，并推送标签。

本地提交记录历史；推送成功后 GitHub 才有对应的备份。尚未提交的内容无法通过提交历史完整恢复。

## 查看与回滚

查看提交：

```sh
git log --oneline --decorate -15
```

对已推送的单个普通提交进行回滚，优先创建一条反向提交，并通过分支合并：

```sh
git switch main
git pull --ff-only
git switch -c fix/revert-change
git revert <commit-sha>
# 检查效果，再推送并合并分支
git push -u origin fix/revert-change
```

`<commit-sha>` 需要替换为实际的提交编号。合并提交或多个存在依赖的提交需要单独判断；不直接套用此命令。不使用强制推送覆盖共享历史。

仅查看基线，可先确保工作区干净，再运行：

```sh
git switch --detach baseline-before-prd
# 查看后回到主分支
git switch main
```

查看旧版本本身不会撤销 `main` 上的修改。

## 文件边界

可提交：代码、PRD、经核验的研究摘要与来源、设计决策、测试说明。

不提交：密码、API key、真实用户的求助内容、可识别的访谈材料。`.gitignore` 只是辅助规则，提交前仍需检查实际文件。
