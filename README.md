# Herdr Config

我的 [Herdr App](https://herdr.dev) 个人配置备份。

## 内容

- `layouts/`：窗口布局，以及 `.state/` 中通过界面保存的布局调整
- `mods/`：已安装的 mods
- `themes/`：主题
- `keys.json`：快捷键
- `programs.json`：程序显示与启动配置
- `settings.json`：字体、缩放、声音等个人设置

不包含 `data/`、`shared.json`、`view.json`、`window.json`、遥测、缓存等运行状态，也不包含 Herdr 自动生成的 `.d.ts` 和 `jsconfig.json`。

`programs.json` 和 `mods/chat/config.json` 含有 macOS 本机安装路径，在其他机器恢复后需要调整。

## 更新备份

在本仓库运行：

```sh
./sync.sh
git add .
git commit -m "chore: update Herdr config"
git push
```

`sync.sh` 默认从 `~/.config/herdr-app` 读取配置，只会修改本仓库，不会写回 Herdr。可通过 `HERDR_APP_HOME` 指定其他配置目录。

## 恢复

将对应文件和目录复制到目标机器的 `~/.config/herdr-app/`。恢复前请先备份已有配置；`keys.json` 需要与已有快捷键合并时，不要直接覆盖。

本仓库包含 Herdr 自带及第三方 mods，相关内容权利归各自作者所有。
