/*! Business OS chat widget. Embed with:
 *  <script src="https://YOUR-BUSINESS-OS-DOMAIN/widget.js" data-key="WIDGET_KEY" async></script>
 */
(function () {
  var script = document.currentScript || document.querySelector('script[src*="/widget.js"][data-key]');
  if (!script || window.__businessOsChat) return;
  window.__businessOsChat = true;
  var key = script.getAttribute("data-key");
  var origin = new URL(script.src).origin;
  var color = script.getAttribute("data-color") || "#4568E8";
  var open = false;

  var btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", "Open chat");
  btn.style.cssText = "position:fixed;right:20px;bottom:20px;z-index:2147483646;width:56px;height:56px;border:0;border-radius:50%;background:" + color + ";color:#fff;box-shadow:0 6px 24px rgba(23,31,43,.25);cursor:pointer;display:flex;align-items:center;justify-content:center";
  btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

  var frame = document.createElement("iframe");
  frame.title = "Chat";
  frame.src = origin + "/widget/" + encodeURIComponent(key);
  frame.style.cssText = "position:fixed;right:20px;bottom:88px;z-index:2147483647;width:370px;max-width:calc(100vw - 40px);height:540px;max-height:calc(100vh - 120px);border:1px solid #E3E6EC;border-radius:12px;box-shadow:0 12px 40px rgba(23,31,43,.22);background:#fff;display:none";

  btn.onclick = function () {
    open = !open;
    frame.style.display = open ? "block" : "none";
    btn.setAttribute("aria-label", open ? "Close chat" : "Open chat");
  };
  document.body.appendChild(frame);
  document.body.appendChild(btn);
})();
