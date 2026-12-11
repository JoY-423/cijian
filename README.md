# 词笺 · Cijian

[English](README.en.md)

词笺是一个 Windows 桌面语言笔记本。把阅读和学习时遇到的英语、德语材料存进书架，回头可以按语言、类型或关键词复习。

![词笺的语言书架，使用演示词条](docs/screenshots/library.png)

## 功能

- 保存单词、短语、句子和文章，填写中文释义、词性、笔记与标签。
- 切换英语和德语书架，搜索原文、释义、笔记或标签。单词按 A–Z 排序，其他记录按最近保存时间显示。
- 手动录入和搜索可离线完成。点「查词 / 翻译」可以在线查询释义和词性。
- 点「窗口置顶」，边阅读边记录。

| 德语书架 | 编辑词条 |
| --- | --- |
| ![筛选德语单词](docs/screenshots/german-shelf.png) | ![编辑词条的释义、词性和例句备注](docs/screenshots/entry-editor.png) |

截图中的词条和备注均为专门编写的演示内容。

## 运行与构建

在 Windows 上准备 Node.js 和 npm，然后执行：

```sh
git clone https://github.com/JoY-423/cijian.git
cd cijian
npm ci
npm start
```

用 `npm test` 运行自动化检查，用 `npm run package` 在 `dist/` 生成 Windows NSIS 安装包。

## 数据与隐私

词条保存在 Electron 的 `userData` 目录内，文件名为 `lingua-shelf-data.json`。迁移电脑前，请单独备份这份 JSON。手动录入与搜索在本机运行，无需账户。

点「查词 / 翻译」时，本次查询文本会发送给第三方词典或翻译服务。如果要让材料留在本机，可以手动填写释义。公开仓库包含程序源码、测试和演示截图。

## 许可证

[MIT](LICENSE)
