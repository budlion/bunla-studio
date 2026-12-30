import {initialLanguage, setLanguage} from "./music.js?v=1";
import {navigation} from "./navigation.js?v=2";

let lang = initialLanguage();
const t = (zh,en) => lang === "zh" ? zh : en;
const refresh = navigation(t);
const toggle = document.querySelector("#lang");
const labels = Array.from(document.querySelectorAll("[data-en]"), el => [el, el.textContent, el.dataset.en]);
const pictures = Array.from(document.querySelectorAll("[data-alt]"), el => [el, el.alt, el.dataset.alt]);
const description = document.querySelector('meta[name="description"]');
const summary = description.content;
const title = document.title;

function render() {
  document.documentElement.lang = t("zh-CN","en");
  document.title = t(title,document.querySelector('meta[property="og:title"]').content);
  description.content = t(summary,document.querySelector('meta[property="og:description"]').content);
  for (const [el,zh,en] of labels) el.textContent = t(zh,en);
  for (const [el,zh,en] of pictures) el.alt = t(zh,en);
  const headline = document.querySelector(".story-copy h2 span");
  if (lang === "zh") headline.textContent = headline.textContent.replace("，","，\n");
  toggle.setAttribute("aria-label",t("Switch to English","切换到中文"));
  toggle.querySelector("span").textContent = t("EN","中文");
  refresh();
}

toggle.onclick = () => {
  lang = t("en","zh");
  setLanguage(lang);
  render();
};
render();

const dialog = document.querySelector("#enlarged");
function show() {
  dialog.showModal();
  dialog.scrollTo(0,0);
}
document.querySelector("#view-full").onclick = show;
document.querySelector("#screen").onclick = event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  show();
};
dialog.onclick = event => {
  if (event.target === dialog) dialog.close();
};
