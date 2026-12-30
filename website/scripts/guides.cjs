// The two guides have the same chapter order. A page may never spill into the next task.
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const docs=path.resolve(__dirname,"../../docs");
const assets=path.resolve(__dirname,"../public/assets");
const out=path.join(docs,"pdf");
const website="https://bunla-studio.app/";
const repository="https://github.com/budlion/bunla-studio/blob/main/";
const groups=[
  [1,"Web Studio","网页编曲"],[4,"Workspace","工作台"],[7,"Play and learn","演奏与练习"],
  [13,"Recording","录音与编辑"],[19,"Mixing","效果与混音"],[23,"Advanced tools","进阶工具"],
  [27,"Settings and support","设置与帮助"],[30,"Technical reference","技术参考"],[35,"Live Score","灵动乐谱"]
];
const css=fs.readFileSync(path.join(__dirname,"guide.css"),"utf8");
const digits=n=>String(n).padStart(2,"0");
const brand='<img alt="" class="logo" src="rabbit.png"> Bunla Studio';
function handbook(zh) {
  const t=(en,cn)=>zh?cn:en;
  const source=path.join(docs,zh?"Getting-Started.zh-CN.md":"Studio-Guide.md");
  const html=execFileSync("pandoc",["-f","gfm","-t","html5","--wrap=none","--syntax-highlighting=none",source],{encoding:"utf8"});
  const pages=html.split(/(?=<h2 id=)/).slice(1);
  if(pages.length!==35) throw Error("Update chapter groups, contents and print checks for the new chapter count.");
  const list=["",""];
  const contents=t("Contents","目录");
  const title=t("User Guide","使用手册");
  function frame(section,n,body) {
    return '<div class="page"><header><a class="folio" href="#index">'+brand+'</a><span>'+section+
      '</span></header><main>'+body+'</main><footer><a href="#index">'+contents+
      '</a><span>Bunla Studio　/　'+title+'　　 '+digits(n)+'</span></footer></div>';
  }
  const chapters=pages.map((page,i)=>{
    const n=i+1;
    const [,id,name]=page.match(/^<h2 id="([^"]+)">(.+?)<\/h2>/);
    const [start,en,cn]=groups.findLast(([first])=>first<=n);
    const column=n<=18?0:1;
    if(n===start)list[column]+='<h3>'+t(en,cn)+'</h3>';
    list[column]+='<a href="#'+id+'"><span>'+name+'</span><b>'+digits(n+2)+'</b></a>';
    return frame(t(en,cn),n+2,'<div class="chapter">'+t('Chapter ','第 ')+digits(n)+t('',' 章')+'</div><article>'+page+'</article>');
  }).join("");
  const cover='<div class="page cover"><div class="byline">'+brand+'</div><h1>'+title+'</h1><p>'+
    t('Web Studio and Bunla Studio 3.4.1 for Mac, iPad and iPhone','网页编曲与 Bunla Studio 3.4.1　/　Mac、iPad 和 iPhone')+
    '</p><section><div class="vinyl"></div><img class="art" src="jiangyue.webp" alt="'+t('Jiangyue record sleeve','《江月》唱片封面')+
    '"></section><footer><a href="#index">'+contents+'　↗</a><a href="'+website+'studio.html?lang='+t('en','zh')+'">'+t('Open Web Studio','打开网页编曲')+'　↗</a></footer></div>';
  const index=frame(t("English","简体中文"),2,'<h2 id="index"><mark>'+contents+'</mark></h2><p>'+
    t("Select a chapter to open it. Use the link at the foot of any page to return.","点击章节名称可跳转至对应页面。点击页脚的“目录”即可返回。")+
    '</p><div class="toc"><section>'+list[0]+'</section><section>'+list[1]+'</section></div>');
  return cover+index+chapters;
}
function worksheet(zh){
  const t=(en,cn)=>zh?cn:en;
  const link=website+'?lang='+t('en','zh');
  const heading=(n,en,cn)=>'<h2><b>'+digits(n)+'</b>'+t(en,cn)+'</h2>';
  const boxes=(title,items,choice)=>'<b>'+title+'</b>'+items.map((x,i)=>'<div class="'+(i===choice?'choice':'')+'">'+x+'</div>').join('');
  const drawings=[
    [t("Harp","竖琴"),"M12 42 Q74 44 117 7"],
    [t("Guzheng","古筝"),"M12 7 Q35 40 117 42"],
    [t("Guqin","古琴"),"M18 12v9m24 0v10m26 -21v9m25 11v10m20 -25v10"],
    [t("My reply","画出我的回应"),""]
  ].map(([name,d])=>'<figure><svg viewBox="0 0 130 50"><path d="'+d+'"/></svg><figcaption>'+name+'</figcaption></figure>').join('');
  const moves=t(['Wait','Reach up','Sweep down','Tap the air'],['等待','向上伸手','向下挥手','轻点空气']);
  const canon=[1,2,3].map(i=>'<tr><td>'+t('Violin ','小提琴 ')+i+'</td>'+[0,1,2,3].map(j=>'<td>'+moves[Math.max(0,j-i+1)]+'</td>').join('')+'</tr>').join('');
  return '<div class="page worksheet"><header><span class="folio">'+brand+'</span>'+t('Family music　 /　 Worksheet','家庭音乐活动　 /　 练习单')+
    '</header><main><h1>'+t("Your turn, my turn","你一句，我一句")+'</h1><p>'+
    t('One player points to the beats while the other chooses a note. Swap roles after each turn.','一人指着格子数拍，另一人选音。每轮结束后交换角色。全程可以用手势代替声音。')+'</p>'+
    heading(1,"Keep the beat through a rest","休止时也要数拍")+'<p>'+
    t('Point to four boxes at a steady speed. Leave beat three silent, then try a note there. Circle your choice.','按相同的速度依次指向四个格子。第三拍先停一拍，再试着加一个音。圈出你喜欢的选择。')+'</p>'+
    '<div class="beats">'+['',1,2,3,4].map(x=>'<b>'+x+'</b>').join('')+
    boxes(t('Call','问句'),['Do','Mi',t('Do · Fa · Rest','Do · Fa · 休止'),'Sol'],2)+
    boxes(t('Reply','答句'),['Sol','Mi','Re',t('Do · Sol · Rest','Do · Sol · 休止')],3)+'</div>'+
    heading(2,"Choose an ending","换一个结尾")+'<p>'+
    t('Let your partner choose the final beat of the reply. Play both rows without a pause. Try a different ending and decide which one to keep.','请同伴选择答句的最后一拍。两行之间不要停顿。换一个结尾再试一次，商量要保留哪一种。')+'</p>'+
    heading(3,"Draw a phrase","画出乐句")+'<p>'+
    t('Trace a line with your finger as you listen. Draw your own reply in the last box for your partner to copy.','听到音乐时，用手指沿着线条移动。在最后一个格子里画出自己的回应，请同伴模仿。')+'</p><section>'+drawings+'</section>'+
    heading(4,"Join the canon","轮流加入合奏")+'<p>'+
    t('Each column lasts eight beats. Start with two players and read down the column to see who moves together. Agree on a signal to stop.','每列持续八拍。先从两个人开始，按列查看同一时刻各自的动作。开始前约好一起停止的手势。')+
    '</p><table><tr><th>'+t('Bars','小节')+'</th><th>1–2</th><th>3–4</th><th>5–6</th><th>7–8</th></tr>'+canon+'</table></main>'+
    '<footer><a href="'+website+'duet.html?lang='+t('en','zh')+'">'+t('Play the duet','打开二重奏')+'</a><a href="'+link+'&amp;side=C&amp;take=full">'+
    t('Listen to Three Violins','听《三把小提琴》')+'</a><a href="'+link+'">bunla-studio.app</a></footer></div>';
}
async function print(browser,zh,sheet){
  const page=await browser.newPage();
  const file=(sheet?'Family-Music'+(zh?'-zh-CN':''):'Bunla-Studio-Guide-'+(zh?'zh-CN':'en'))+'.pdf';
  const lang=zh?"zh-CN":"en";
  const name=sheet?(zh?'家庭音乐练习单':'Family Music'):(zh?'使用手册':'User Guide');
  const html='<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><title>Bunla Studio · '+name+'</title><style>'+css+'</style></head><body>'+
    (sheet?worksheet(zh):handbook(zh))+'</body></html>';
  await page.route('**/*',route=>{
    const pathname=new URL(route.request().url()).pathname.slice(1);
    if(!pathname)return route.fulfill({contentType:"text/html",body:html});
    const dir=pathname.startsWith('images/')?path.join(docs,'images'):assets;
    const resource=path.join(dir,path.basename(pathname));
    return fs.existsSync(resource)?route.fulfill({path:resource}):route.abort();
  });
  await page.emulateMedia({media:"print"});
  await page.goto("https://print.invalid/");
  const audit=await page.evaluate(async({website,repository})=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(img=>img.decode()));
    for(const a of document.links){
      const href=a.getAttribute("href");
      if(href.startsWith("#")){
        if(!document.getElementById(decodeURIComponent(href.slice(1))))throw Error("Missing chapter "+href);
      }else if(!/^https?:/.test(href)){
        a.href=href.startsWith("pdf/Family-Music")?website+"assets/"+href.slice(4):new URL(href,repository+"docs/").href;
      }
    }
    for(const p of document.querySelectorAll("article p:has(> img:only-child)")){
      const img=p.firstElementChild,figure=document.createElement('figure'),caption=document.createElement('figcaption');
      caption.innerText=img.alt;
      p.replaceWith(figure);
      figure.append(img,caption);
    }
    for(const label of document.querySelectorAll("article strong")){
      if(label.textContent.length<=16)label.style.whiteSpace="nowrap";
    }
    for(const b of document.querySelectorAll("blockquote")){
      if(/^(Important|注意)/.test(b.innerText.trim()))b.className="caution";
    }
    return [...document.querySelectorAll(".page")].map((el,i)=>{
      const main=el.querySelector("main"),body=el.querySelector('article'),foot=el.querySelector("footer");
      const room=()=>foot.getBoundingClientRect().top-main.getBoundingClientRect().bottom;
      const excess=()=>foot.getBoundingClientRect().bottom-el.getBoundingClientRect().bottom+52;
      if(body){
        const size=parseFloat(getComputedStyle(body).fontSize);
        // Keep one task, its illustration and the recovery instructions on the same page.
        for(let v=size;v>=14;v-=.25){
          body.style.fontSize=v+'px';
          if(excess()<=1 && room()>=16)break;
          if(v<=14.75)body.style.lineHeight="1.48";
          const image=body.querySelector('img');
          if(image)image.style.maxHeight=Math.max(180,345-(size-v+.25)*88)+'px';
        }
      }
      if(main && (excess()>1 || room()<16 || el.scrollWidth>el.clientWidth+1 || main.innerText.includes('**')))
        return [i+1,Math.round(excess()),Math.round(room()),main.innerText.includes('**')?'markup':'layout'];
      return null;
    }).filter(Boolean);
  },{website,repository});
  if(audit.length)throw Error(file+" "+JSON.stringify(audit));
  const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true,tagged:true,outline:true});
  if(pdf.length>12*1024**2)throw Error("File too large for distribution");
  fs.writeFileSync(path.join(out,file),pdf);
  console.log(file,pdf.length);
  await page.close();
}
// The offline kit carries a 2x copy of the record banner. Keep its label
// self-contained so it also works when a reader is offline.
async function banner(browser) {
  const file = path.join(docs, "images/Bunla-Studio.svg");
  const icon = path.resolve(docs, "../Icons.xcassets/AppIcon.appiconset/icon_512x512.png");
  const source = fs.readFileSync(file, "utf8");
  const label = /data:image\/png;base64,[a-zA-Z0-9+/=]+/g;
  if (source.match(label)?.length !== 1) throw Error("Expected a single embedded Studio icon");
  const svg = source.replace(label, "data:image/png;base64," + fs.readFileSync(icon, "base64"));
  const page = await browser.newPage({viewport:{width:1200,height:246},deviceScaleFactor:2});
  await page.setContent('<style>body{margin:0}img{display:block}</style><img src="data:image/svg+xml;base64,' +
    Buffer.from(svg).toString("base64") + '">');
  await page.evaluate(() => document.images[0].decode());
  const png = await page.screenshot({omitBackground:true});
  await page.close();
  fs.writeFileSync(file, svg);
  fs.writeFileSync(path.join(docs, "images/Bunla-Studio.png"), png);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH});
  try {
    if (process.argv.includes("--banner-only")) return await banner(browser);
    for (const zh of [false,true])
      for (const sheet of process.argv.includes("--manuals-only")?[false]:[false,true])
        await print(browser,zh,sheet);
  }
  finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
