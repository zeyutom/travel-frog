// =========================================================================
// 微信 JS-SDK 接入 · 自定义"发送给朋友 / 分享到朋友圈"卡片
// -------------------------------------------------------------------------
// 微信 JS-SDK 要求：
//   1) 要有一个"公众号"（订阅号/服务号/企业号都行），不需要认证
//      注册地址：https://mp.weixin.qq.com
//   2) 后台 "公众号设置 → 功能设置 → JS 接口安全域名" 里填上你的部署域名
//      （例如 tom-frog.pages.dev 或 xxxx.github.io）
//   3) 部署一个后端签名接口，用 AppID+AppSecret 换 access_token，再换 jsapi_ticket
//      最后把 (appId, timestamp, nonceStr, signature) 返回给前端
//      —— 没有后端就没法 config，微信这块没法绕过
//
// 如果没有公众号 / 不想搞后端，下面的代码会自动走"复制链接"降级方案，
// 朋友点开链接后在微信内置浏览器里照样能玩，只是分享卡片的标题/封面用的是
// og meta 默认值，不是自定义的。
// =========================================================================

const WeChatShare = (() => {
  // —— 配置（有公众号后填这里）——
  const CONFIG = {
    appId: '',                  // e.g. 'wx1234567890abcdef'
    signEndpoint: '',            // e.g. 'https://your-api.com/wx-sign?url='
    shareTitle: '旅行青蛙 · 呱呱的明信片',
    shareDesc:  '给一只爱旅行的小青蛙备便当、收明信片、集朋友～',
    shareIcon:  'icon.svg',      // 最好是 > 300x300 的实心 PNG/JPG
  };

  function isInWeChat() {
    return /micromessenger/i.test(navigator.userAgent);
  }

  // 动态加载 JS-SDK（按需）
  function loadSdk() {
    return new Promise((resolve, reject) => {
      if (window.wx) return resolve(window.wx);
      const s = document.createElement('script');
      s.src = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js';
      s.onload = () => resolve(window.wx);
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function initIfPossible() {
    if (!isInWeChat()) return false;
    if (!CONFIG.appId || !CONFIG.signEndpoint) {
      console.info('[wx-share] 没配 appId/signEndpoint，走降级。');
      return false;
    }
    try {
      const url = location.href.split('#')[0];
      const res = await fetch(CONFIG.signEndpoint + encodeURIComponent(url));
      const { appId, timestamp, nonceStr, signature } = await res.json();
      const wx = await loadSdk();

      wx.config({
        debug: false,
        appId, timestamp, nonceStr, signature,
        jsApiList: ['updateAppMessageShareData', 'updateTimelineShareData'],
      });

      wx.ready(() => {
        const shareData = {
          title: CONFIG.shareTitle,
          desc:  CONFIG.shareDesc,
          link:  url,
          imgUrl: new URL(CONFIG.shareIcon, url).href,
        };
        wx.updateAppMessageShareData(shareData);
        wx.updateTimelineShareData(shareData);
        console.info('[wx-share] 自定义卡片已启用');
      });
      return true;
    } catch (e) {
      console.warn('[wx-share] 初始化失败，走降级', e);
      return false;
    }
  }

  // 手动触发的分享：在微信里会弹提示引导用户点右上角菜单；不在微信就复制链接
  function triggerShare(toastFn) {
    if (isInWeChat()) {
      toastFn && toastFn('点右上角 ⋯ → 发送给朋友 / 分享到朋友圈');
    } else {
      const url = location.href;
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(
        () => toastFn && toastFn('链接已复制，去微信贴给朋友吧'),
        () => prompt('复制这个链接分享给朋友：', url)
      );
      else prompt('复制这个链接分享给朋友：', url);
    }
  }

  return { initIfPossible, triggerShare, isInWeChat };
})();
