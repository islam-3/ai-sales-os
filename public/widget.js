/*
 * Naroxe website chat button.
 *
 *   <script src="https://www.getnaroxe.com/widget.js" data-business="SLUG" async></script>
 *
 * Adds a floating chat button in the business's brand colour. On a desktop
 * screen it opens the chat in a panel on the page; on a phone it opens the
 * full chat page. UTM parameters (and fbclid / gclid) on the host page are
 * passed through to the chat, so a lead keeps its source.
 *
 * Built not to disturb the host site:
 *   - everything is inside one Shadow DOM, so no CSS leaks in or out;
 *   - no cookies and no storage of its own; it works with both blocked;
 *   - one small request for the colour; if it fails, nothing is drawn;
 *   - nothing global except one guard flag, window.__naroxeWidget.
 * Optional: data-position="left" puts the button bottom-left.
 */
(function () {
  "use strict";
  try {
    if (window.__naroxeWidget) return;

    var script = document.currentScript || document.querySelector('script[data-business][src*="widget.js"]');
    if (!script) return;
    var slug = (script.getAttribute("data-business") || "").trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,80}$/.test(slug)) return;
    var origin;
    try { origin = new URL(script.src, location.href).origin; } catch (e) { return; }
    window.__naroxeWidget = true;

    var LABELS = {
      en: ["Chat with us", "Close"],
      ar: ["\u062a\u062d\u062f\u062b \u0645\u0639\u0646\u0627", "\u0625\u063a\u0644\u0627\u0642"],
      ru: ["\u041d\u0430\u043f\u0438\u0448\u0438\u0442\u0435 \u043d\u0430\u043c", "\u0417\u0430\u043a\u0440\u044b\u0442\u044c"],
      tr: ["Bize yaz\u0131n", "Kapat"],
      es: ["Chatea con nosotros", "Cerrar"],
      zh: ["\u5728\u7ebf\u54a8\u8be2", "\u5173\u95ed"],
      ja: ["\u30c1\u30e3\u30c3\u30c8\u3067\u76f8\u8ac7", "\u9589\u3058\u308b"],
    };
    function labelsFor(code) {
      var c = String(code || "").toLowerCase().split(/[-_]/)[0];
      return LABELS[c] || LABELS.en;
    }

    // The chat URL: the host page's campaign parameters and where the visitor came from.
    function chatUrl() {
      var url = origin + "/chat/" + encodeURIComponent(slug) + "?embed=1";
      var keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"];
      var here = new URLSearchParams(location.search);
      for (var i = 0; i < keys.length; i++) {
        var v = here.get(keys[i]);
        if (v) url += "&" + keys[i] + "=" + encodeURIComponent(v.slice(0, 300));
      }
      var ref = "";
      try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) { ref = ""; }
      if (!ref || ref === location.hostname) ref = location.hostname;
      if (ref) url += "&ref=" + encodeURIComponent(ref);
      return url;
    }

    function isDark(hex) {
      var m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
      if (!m) return true;
      var n = parseInt(m[1], 16);
      var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      return (0.299 * r + 0.587 * g + 0.114 * b) < 160;
    }

    function draw(config) {
      var color = /^#[0-9a-fA-F]{6}$/.test(config.color) ? config.color : "#111827";
      var ink = isDark(color) ? "#ffffff" : "#111827";
      var labels = labelsFor(config.language || navigator.language);
      var left = script.getAttribute("data-position") === "left";

      var host = document.createElement("div");
      host.setAttribute("data-naroxe-widget", "");
      host.style.cssText = "all:initial;position:fixed;bottom:0;" + (left ? "left:0" : "right:0") + ";z-index:2147483000;";
      var root = host.attachShadow({ mode: "open" });
      var side = left ? "left" : "right";
      root.innerHTML =
        "<style>" +
        ":host{all:initial}" +
        "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}" +
        ".btn{position:fixed;bottom:20px;" + side + ":20px;width:58px;height:58px;border-radius:50%;border:0;padding:0;cursor:pointer;" +
        "background:" + color + ";color:" + ink + ";box-shadow:0 6px 20px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;" +
        "transition:transform .15s ease}" +
        ".btn:hover{transform:scale(1.06)}.btn:focus-visible{outline:3px solid " + color + ";outline-offset:3px}" +
        ".btn svg{width:26px;height:26px;fill:currentColor}" +
        ".panel{position:fixed;bottom:90px;" + side + ":20px;width:380px;height:min(640px,calc(100vh - 120px));max-width:calc(100vw - 24px);" +
        "border-radius:16px;background:#fff;box-shadow:0 12px 48px rgba(0,0,0,.3);display:none;border:1px solid rgba(0,0,0,.08)}" +
        ".clip{width:100%;height:100%;border-radius:16px;overflow:hidden}" +
        ".panel.open{display:block}" +
        ".clip iframe{width:100%;height:100%;border:0;display:block;background:#fff}" +
        ".x{position:absolute;top:-12px;" + (left ? "left" : "right") + ":-12px;z-index:1;width:28px;height:28px;border-radius:50%;border:2px solid #fff;cursor:pointer;" +
        "background:#111827;color:#fff;font-size:16px;line-height:22px;padding:0}" +
        "@media (prefers-reduced-motion:reduce){.btn{transition:none}}" +
        "</style>" +
        '<button class="btn" type="button" aria-expanded="false" aria-label="' + labels[0] + '" title="' + labels[0] + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.5 1.2 4.7 3.2 6.3L4.4 21l3.6-1.7c1.2.4 2.5.6 4 .6 5.5 0 10-3.9 10-8.6S17.5 3 12 3z"/></svg></button>' +
        '<div class="panel" role="dialog" aria-label="' + (config.name || labels[0]).replace(/[<>"&]/g, "") + '"><div class="clip"></div><button class="x" type="button" aria-label="' + labels[1] + '">\u00d7</button></div>';

      var btn = root.querySelector(".btn");
      var panel = root.querySelector(".panel");
      var close = root.querySelector(".x");
      var frame = null;

      function phone() {
        // A narrow window, or a small touch screen: many phone sites have no viewport meta,
        // so the page is laid out 980px wide and only the device's own size says "phone".
        var small = Math.min(screen.width || 9999, screen.height || 9999) < 700;
        var touch = "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;
        return window.innerWidth < 640 || (small && touch);
      }
      function open() {
        if (phone()) {
          // A phone gets the whole chat page, not a cramped panel on top of the site.
          window.open(chatUrl().replace("?embed=1&", "?").replace("?embed=1", ""), "_blank", "noopener");
          return;
        }
        if (!frame) {
          frame = document.createElement("iframe");
          frame.title = config.name || labels[0];
          frame.setAttribute("allow", "clipboard-write");
          frame.src = chatUrl();
          root.querySelector(".clip").appendChild(frame);
        }
        panel.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      }
      function shut() {
        panel.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
        btn.focus();
      }
      btn.addEventListener("click", function () { panel.classList.contains("open") ? shut() : open(); });
      close.addEventListener("click", shut);
      root.addEventListener("keydown", function (e) { if (e.key === "Escape" && panel.classList.contains("open")) shut(); });

      document.body.appendChild(host);
    }

    function start() {
      fetch(origin + "/api/widget/config?business=" + encodeURIComponent(slug), { credentials: "omit", mode: "cors" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (config) { if (config && config.color) draw(config); })
        .catch(function () { /* no button; the site is unaffected */ });
    }
    if (document.body) start();
    else document.addEventListener("DOMContentLoaded", start);
  } catch (e) {
    /* never throw into the host page */
  }
})();
