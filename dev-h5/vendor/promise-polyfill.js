// 来自 HBuilderX 内置 Vue 3.5 运行时（vapor 构建）在 runtime-core 里引用了 promise-polyfill，
// 这里用原生 Promise 顶上；本项目只跑 Android WebView / 现代浏览器，不需要 polyfill。
export default Promise
