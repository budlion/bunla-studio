// Use the same keyboard, touch and dismissal behavior across product pages.
export function navigation(t) {
  const navButton = document.querySelector("#nav-toggle");
  const nav = document.querySelector("#main-nav");
  function menuState(open) {
    navButton.setAttribute("aria-expanded", String(open));
    navButton.setAttribute("aria-label", open ? t("关闭菜单", "Close menu") : t("打开菜单", "Open menu"));
  }
  navButton.onclick = () => menuState(navButton.getAttribute("aria-expanded") !== "true");
  document.addEventListener("click", event => {
    if (!navButton.contains(event.target)) menuState(false);
  });
  document.addEventListener("focusin", event => {
    if (!nav.contains(event.target) && !navButton.contains(event.target)) menuState(false);
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && navButton.getAttribute("aria-expanded") === "true") {
      menuState(false);
      navButton.focus();
    }
  });
  matchMedia("(max-width:930px)").addEventListener("change", () => menuState(false));
  return () => {
    menuState(false);
    for (const link of document.querySelectorAll("a[data-product]")) {
      const url = new URL(link.href);
      url.searchParams.set("lang", t("zh","en"));
      link.href = url;
    }
    nav.setAttribute("aria-label", t("页面导航", "Site navigation"));
  };
}
