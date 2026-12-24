import {initialLanguage, setLanguage} from "./music.js?v=1";
import {navigation} from "./navigation.js?v=2";

let language = initialLanguage();
const t = (zh, en) => language === "zh" ? zh : en;
const refreshNavigation = navigation(t);
const button = document.querySelector("#lang");
const content = [...document.querySelectorAll("[data-en]")].map(el => [el, el.textContent, el.dataset.en]);
const images = [...document.querySelectorAll("[data-alt]")].map(el => [el, el.alt, el.dataset.alt]);
const description = document.querySelector('meta[name="description"]');
const original = description.content;

function translate() {
  document.documentElement.lang = t("zh-CN", "en");
  document.title = "Bunla Play · " + t("乐器演奏与灵动乐谱", "Instruments and Live Score");
  description.content = t(original, document.querySelector('meta[property="og:description"]').content);
  for (const [el, zh, en] of content) el.textContent = t(zh, en);
  for (const [el, zh, en] of images) el.alt = t(zh, en);
  button.querySelector("span").textContent = t("EN","中文");
  button.setAttribute("aria-label",t("Switch to English","切换到中文"));
  refreshNavigation();
}

button.onclick = () => {
  language = t("en","zh");
  setLanguage(language);
  translate();
};
translate();
