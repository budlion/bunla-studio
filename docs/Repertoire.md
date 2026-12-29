# Repertoire for Play and Studio

The same offline catalog feeds both Live Score readers. Open **Repertoire** from the empty reader, the book button or **Options**. Select Piano or Guitar and a level, or search in English and Simplified Chinese. All levels are available from the start. Search also covers composer, selected alternative titles and catalog numbers. The keyboard supports arrow navigation, Enter and Escape.

Choosing a study starts **Wait for me** on the selected surface. Switch to Listen for a demonstration. Back returns to the previous file, project or PDF comparison, paused at the saved position. Opening another study does not replace that return point. Importing a valid new file replaces the reader session.

## Continue and arrange

Each app remembers one position per work on this device. **Continue** opens the most recent study. Use the resume control beside another work to recall its instrument, bar, speed and loop, paused. Select the title to start from the beginning. The × removes only that work’s position. Existing single bookmarks still work. If local storage is unavailable, positions last until the reader closes.

In Play, choose **Options → Open in Studio**. Copy the code into Studio’s Repertoire search and select the result. The hosted web player also offers a direct link. A code such as `BP1.twinkle.G3.2.75` refers to a local catalog entry, Guitar, bar 3, a two-bar loop and 75% practice speed. It carries no project, imported file, MIDI performance, effects or account data. Both apps need the corresponding catalog entry.

In Studio, choose **Add loop as new track** for the selected bars, including both endpoints of an **A–B loop**. With the loop off, **Add study as new track** adds the catalog melody, including only the excerpt for an excerpt entry. Choose a project bar (default 1) or the first bar after the project. Check the extension before confirming. The new part follows project tempo and keeps the timing inside the passage, including pickups. Two 2/4 source bars fit in one 4/4 project bar. Cancel leaves the study open. One undo removes the track and any added bars. If another browser tab has saved a newer version, reopen the project before retrying.

## What is included

- 200 different works. The 48 **Full melody** entries follow the complete written tune in the cited short score, once through. Repeats and extra verses are not expanded. The other 152 studies present an excerpt, a theme, or one line from a larger work. They omit accompaniment and lyrics.
- Each exercise is a single playable line. Upper notes reduce chords to one pitch. A vocal line can start after an omitted piano introduction. Bar boundaries include pickups. Notes end before the next attack or the end of a selection. Tempo is a practice starting point, capped at 120 quarter notes per minute.
- The same pitches work on a standard six-string guitar with 22 frets and on the piano. Eleven studies move the whole line by an octave for range. An arrow with a semitone count marks this in the picker. No transposition counts as another work.
- Each instrument has five equally sized groups. The grades describe the study, not the difficulty of the complete composition. They rank attack rate, rhythmic variety, leaps and span, then weight black keys on piano and register and estimated position changes on guitar. 87 works fall in different groups on the two instruments. These are relative recommendations, not accredited exam grades.

## Source register

The shared asset `website/studio/live-score-repertoire.js` holds the edition, localized titles, stable identifier and literal note events at 480 ticks per quarter. Playback uses the existing local instruments. It requires no recordings, external score requests or account. The historical edition is the source for each selection. The catalog uses the following transcriptions and reference numbers.

- 110 [Mutopia](https://www.mutopiaproject.org/legal.html) public-domain entries with dated historical source editions. The linked record identifies the publication and transcription.
- 48 public-domain melodies from the Crane books, Moffat and the 1922 carol collection in Project Gutenberg. Each identifier includes the transcription filename.
- 37 public-domain song scores transcribed by [OpenScore Lieder](https://github.com/OpenScore/Lieder) under CC0. The source field gives the historical edition and IMSLP scan. The identifier is the transcription ID.
- Four themes entered for this collection from the linked historical scores and one violin line from the [Canon example](../Examples/Canon-Classical.json), using the manuscript reference in [Notices](../THIRD_PARTY_NOTICES.md).

## Index

The two numbers are the piano and guitar levels. Click a title to inspect its source record. Only the study data ships with the reader.

| Work | 中文 | Piano / Guitar | Scope | Edition or catalog reference |
| --- | --- | --- | --- | --- |
| [Twinkle, Twinkle, Little Star](https://imslp.org/wiki/12_Variations_on_%27Ah%2C_vous_dirai-je_maman%27%2C_K.265/300e_%28Mozart%2C_Wolfgang_Amadeus%29) | 小星星变奏曲 · 主题 | 1 / 1 | Excerpt | K.265 · Breitkopf & Härtel, 1878, W.A.M.265 |
| [Ode to Joy](https://imslp.org/wiki/Symphony_No.9_-_An_die_Freude_%28Beethoven%2C_Ludwig_van%29) | 欢乐颂 | 1 / 1 | Excerpt | Symphony No. 9, IV · Breitkopf & Härtel, 1864, B.9 |
| [Hot Cross Buns](https://www.gutenberg.org/ebooks/25432) | 十字面包 | 3 / 3 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-hotcrossbuns |
| [Canon in D](https://digital.staatsbibliothek-berlin.de/werkansicht/?PPN=PPN728499177) | D大调卡农 | 2 / 4 | Excerpt | P.37 · Berlin, Mus.ms. 16481/8 · Violin I, 3–10 |
| [Wiegenlied](https://imslp.org/wiki/Special:ReverseLookup/81909) | 摇篮曲 | 2 / 2 | Excerpt | Op.49, B&H 1926–27, J.B.148 · IMSLP 81909 · OpenScore lc5701612 |
| [Minuet in G Major](https://imslp.org/wiki/Bach-anh-114_%28Bach%2C_Johann_Sebastian%29) | G大调小步舞曲 | 2 / 3 | Excerpt | BWV Anh. 114 · Bach-Gesellschaft XLIII/2, 1894 |
| [London Bridge Is Falling Down](https://www.gutenberg.org/ebooks/55107) | 伦敦桥 | 2 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-25_london_bridge |
| [Jack and Jill](https://www.gutenberg.org/ebooks/25418) | 杰克和吉尔 | 1 / 2 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-jackandjill |
| [Good King Wenceslas](https://www.gutenberg.org/ebooks/72492) | 好国王温塞斯拉斯 | 1 / 1 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-wenceslas |
| [The First Nowell](https://www.gutenberg.org/ebooks/72492) | 第一支圣诞歌 | 1 / 1 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-firstnowell |
| [Sakura-Miyotote](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1971) | 樱花 | 4 / 4 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1971 |
| [27. Greensleeves to a Ground with Division](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1730) | 绿袖子 | 2 / 2 | Excerpt | Facsimile from 1705 edition (4e) of Playford's Division Violin (second part), Royal College of Music, London · Mutopia 1730 |
| [Ständchen](https://imslp.org/wiki/Special:ReverseLookup/60828) | 小夜曲 | 2 / 3 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc5004835 |
| [Heidenröslein](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1555) | 野玫瑰 | 2 / 4 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1555 |
| [In the Hall of the Mountain King](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1888) | 山魔王的宫殿 | 5 / 3 | Excerpt | The University Society, 1918 · Mutopia 1888 |
| [Kinderscenen - Traümerei](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=504) | 梦幻曲 | 3 / 4 | Excerpt | Leichte Stucke, 1900 · Mutopia 504 |
| [Sonata No. 8 “Pathétique”](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=295) | 悲怆奏鸣曲 · 第二乐章 | 4 / 4 | Excerpt | Berners, 1908 (edited by A. Winterberger); Peters, 1910 · Mutopia 295 |
| [Prelude: Op. 28, No. 4 ('Suffocation')](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=468) | E小调前奏曲 | 1 / 1 | Excerpt | Peters, 1879 · Mutopia 468 |
| [Für Elise](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=931) | 致爱丽丝 | 5 / 5 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 931 |
| [Prelude in C Major](https://imslp.org/wiki/Prelude%20and%20Fugue%20in%20C%20major%2C%20BWV%20846%20%28Bach%2C%20Johann%20Sebastian%29) | C大调前奏曲 · 平均律 I | 5 / 5 | Excerpt | BWV 846 · Bach-Gesellschaft XIV, Kroll, 1866 |
| [Suite Bergamasque: Clair de Lune](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1778) | 月光 | 5 / 5 | Excerpt | E. Fromont (1905) · Mutopia 1778 |
| [Première Arabesque](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1777) | 第一阿拉伯风格曲 | 5 / 5 | Excerpt | Durand et Fils (1904) · Mutopia 1777 |
| [The Entertainer](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=263) | 演艺人 | 5 / 5 | Excerpt | Reproduction of original edition (1902) · Mutopia 263 |
| [Maple Leaf Rag](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=23) | 枫叶拉格 | 5 / 5 | Excerpt | Reproduction of original edition (1899) · Mutopia 23 |
| [March of the Wooden Soldiers](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1806) | 木偶兵进行曲 | 2 / 3 | Excerpt | Schirmer, 1904 · Mutopia 1806 |
| [Der Lindenbaum](https://imslp.org/wiki/Special:ReverseLookup/60822) | 菩提树 | 1 / 1 | Excerpt | Winterreise D.911, B&H 1895, F.S.878–904 · IMSLP 60822 · OpenScore lc5016466 |
| [Lieder ohne Worte: Venetianisches Gondellied, Op.30 No.6](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1741) | 威尼斯船歌 | 2 / 2 | Excerpt | Breitkopf & Härtel, 1874-1877 · Mutopia 1741 |
| [Ave Maria: Meditation on the First Prelude in C by J. S. Bach](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2167) | 圣母颂 | 2 / 4 | Excerpt | Heugel, 1856 · Mutopia 2167 |
| [Moments Musicaux No. 3 in F Minor](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1023) | 音乐瞬间 · 第三首 | 5 / 5 | Excerpt | Sauer & Leidersdorf, Wien, 1827 · Mutopia 1023 |
| [Impromptu in Ges-dur](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1193) | 降G大调即兴曲 | 1 / 1 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 1193 |
| [Als die alte Mutter](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=584) | 母亲教我的歌 | 2 / 3 | Excerpt | The University Society, 1904 · Mutopia 584 |
| [Kinderscenen - Von fremden Ländern und Menschen](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=354) | 异国和异国的人们 | 2 / 3 | Excerpt | Leichte Stucke, 1900 · Mutopia 354 |
| [Wedding-day at Troldhaugen](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=781) | 特罗尔豪根的婚礼日 | 5 / 5 | Excerpt | Schirmer, 1903 · Mutopia 781 |
| [2. Intermezzo](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=535) | A大调间奏曲 | 3 / 4 | Excerpt | N. Simrock, 1892 · Mutopia 535 |
| [Little Bo-Peep](https://www.gutenberg.org/ebooks/25418) | 小波佩找羊 | 2 / 1 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-bopeep |
| [Cock Robin and Jenny Wren](https://www.gutenberg.org/ebooks/25418) | 知更鸟与鹪鹩 | 4 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-cockrobin |
| [Hickory Dickory Dock](https://www.gutenberg.org/ebooks/25418) | 滴答钟 | 3 / 2 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-dickory |
| [Ding Dong Bell](https://www.gutenberg.org/ebooks/25418) | 叮咚钟声 | 3 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-dingdong |
| [A Frog He Would A-Wooing Go](https://www.gutenberg.org/ebooks/25418) | 青蛙去求婚 | 4 / 4 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-frogwooing |
| [Hush-a-Bye Baby](https://www.gutenberg.org/ebooks/25418) | 摇啊摇，小宝宝 | 1 / 2 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-hushaby |
| [Little Jack Horner](https://www.gutenberg.org/ebooks/25418) | 小杰克霍纳 | 3 / 1 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-jackhorner |
| [The Jolly Miller](https://www.gutenberg.org/ebooks/25418) | 快乐的磨坊主 | 3 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-jollymiller |
| [King Arthur](https://www.gutenberg.org/ebooks/25418) | 亚瑟王 | 5 / 4 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-kingarthur |
| [Mrs Bond](https://www.gutenberg.org/ebooks/25418) | 邦德太太 | 4 / 4 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-mrsbond |
| [Here We Go Round the Mulberry Bush](https://www.gutenberg.org/ebooks/25418) | 绕着桑树丛 | 4 / 4 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-mulberry |
| [Oranges and Lemons](https://www.gutenberg.org/ebooks/25418) | 橙子和柠檬 | 3 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-oranges |
| [Puss at Court](https://www.gutenberg.org/ebooks/25418) | 猫咪进宫 | 3 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-puss |
| [Sing a Song of Sixpence](https://www.gutenberg.org/ebooks/25418) | 六便士之歌 | 3 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-sixpence |
| [Tom, the Piper’s Son](https://www.gutenberg.org/ebooks/25418) | 风笛手的儿子汤姆 | 4 / 3 | Full melody | W. Crane · The Baby’s Opera, 1877 · Project Gutenberg 25418-tom |
| [Aiken Drum](https://www.gutenberg.org/ebooks/25432) | 艾肯鼓 | 4 / 4 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-aikendrum |
| [On the Bridge of Avignon](https://www.gutenberg.org/ebooks/25432) | 在阿维尼翁桥上 | 2 / 2 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-avignon |
| [The Shepherdess](https://www.gutenberg.org/ebooks/25432) | 小牧羊女 | 4 / 4 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-bergere |
| [The Household](https://www.gutenberg.org/ebooks/25432) | 家中的小伙伴 | 4 / 4 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-hausegesinde |
| [The Little Woman](https://www.gutenberg.org/ebooks/25432) | 小妇人 | 4 / 3 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-littlewoman |
| [Looby Loo](https://www.gutenberg.org/ebooks/25432) | 跳圈舞 | 2 / 2 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-looby |
| [Lucy Locket](https://www.gutenberg.org/ebooks/25432) | 露西的口袋 | 2 / 3 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-lucylocket |
| [The Little Hunter](https://www.gutenberg.org/ebooks/25432) | 小猎人 | 3 / 4 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-petitchasseur |
| [Polly Put the Kettle On](https://www.gutenberg.org/ebooks/25432) | 波莉架上水壶 | 4 / 4 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-polly |
| [Ring Dance](https://www.gutenberg.org/ebooks/25432) | 圆圈舞 | 2 / 3 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-ringeltanz |
| [Three Little Kittens](https://www.gutenberg.org/ebooks/25432) | 三只小猫 | 3 / 2 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-threelittlekittens |
| [Two Hares](https://www.gutenberg.org/ebooks/25432) | 两只野兔 | 4 / 4 | Full melody | L. & W. Crane · The Baby’s Bouquet, 1878 · Project Gutenberg 25432-zweihasen |
| [The North Wind](https://www.gutenberg.org/ebooks/55107) | 北风 | 2 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-15_the_north_wind |
| [Old King Cole](https://www.gutenberg.org/ebooks/55107) | 老国王科尔 | 3 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-17_old_king_cole |
| [I Saw Three Ships](https://www.gutenberg.org/ebooks/55107) | 我看见三艘船 | 2 / 3 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-21_i_saw_three_ships |
| [Simple Simon](https://www.gutenberg.org/ebooks/55107) | 天真的西蒙 | 1 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-35_simple_simon |
| [Three Mice](https://www.gutenberg.org/ebooks/55107) | 三只老鼠 | 3 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-41_three_mice |
| [See-Saw, Marjorie Daw](https://www.gutenberg.org/ebooks/55107) | 跷跷板 | 4 / 3 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-45_see-saw_marjorie_daw |
| [There Was a Crooked Man](https://www.gutenberg.org/ebooks/55107) | 弯弯曲曲的人 | 3 / 3 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-47_there_was_a_crooked_man |
| [Lavender’s Blue](https://www.gutenberg.org/ebooks/55107) | 薰衣草是蓝色的 | 1 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-49_lavenders_blue |
| [I Had a Little Nut Tree](https://www.gutenberg.org/ebooks/55107) | 我有一棵小坚果树 | 4 / 2 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-57_i_had_a_little_nut-tree |
| [Sleep, Baby, Sleep](https://www.gutenberg.org/ebooks/55107) | 安睡吧，小宝宝 | 1 / 1 | Full melody | A. Moffat · Little Songs of Long Ago, Augener, 1912 · Project Gutenberg 55107-63_sleep_baby_sleep |
| [The Boar’s Head Carol](https://www.gutenberg.org/ebooks/72492) | 野猪头颂歌 | 1 / 1 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-boarshead |
| [God Rest You Merry, Gentlemen](https://www.gutenberg.org/ebooks/72492) | 祝愿世人皆快乐 | 1 / 1 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-godrest |
| [Good Christian Men, Rejoice](https://www.gutenberg.org/ebooks/72492) | 善良的人们，欢欣吧 | 1 / 2 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-goodchristian |
| [The Holly and the Ivy](https://www.gutenberg.org/ebooks/72492) | 冬青与常春藤 | 3 / 2 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-hollyivy |
| [Joseph](https://www.gutenberg.org/ebooks/72492) | 约瑟夫 | 4 / 3 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-joseph |
| [The Moon Shines Bright](https://www.gutenberg.org/ebooks/72492) | 皓月高悬 | 3 / 1 | Full melody | Christmas Carols, Macmillan, 1922 · Project Gutenberg 72492-moon |
| [Minuet in B-flat major](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1014) | 降B大调小步舞曲 | 4 / 4 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1014 |
| [Polonaise in G minor](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1016) | G小调波兰舞曲 | 4 / 4 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1016 |
| [Minuet in A minor](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1612) | A小调小步舞曲 | 1 / 2 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1612 |
| [Minuet in C minor](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1613) | C小调小步舞曲 | 2 / 3 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1613 |
| [March in E-flat major](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1614) | 降E大调进行曲 | 5 / 5 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1614 |
| [Aria “Warum betrübst du dich”](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1622) | 你为何忧伤 | 2 / 1 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1622 |
| [Chorale setting "Gib dich zufrieden und sei stille" in F major](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1006) | 安于现状，静心等候 | 1 / 1 | Excerpt | Bach-Gesellschaft Ausgabe 1851-1899 Band 43 (1894) · Mutopia 1006 |
| [WTC I, Prelude II · BWV 847](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=550) | 平均律 I · C小调前奏曲 | 5 / 5 | Excerpt | Breitkopf & Hartel, 1866 · Mutopia 550 |
| [WTC I, Prelude III · BWV 848](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=561) | 平均律 I · 升C大调前奏曲 | 5 / 5 | Excerpt | Breitkopf & Hartel, 1866 · Mutopia 561 |
| [WTC I, Prelude IV · BWV 849](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=562) | 平均律 I · 升C小调前奏曲 | 5 / 4 | Excerpt | Breitkopf & Hartel, 1866 · Mutopia 562 |
| [WTC I, Prelude V · BWV 850](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1496) | 平均律 I · D大调前奏曲 | 5 / 5 | Excerpt | Breitkopf & Härtel, 1866 · Mutopia 1496 |
| [WTC I, Fugue VI · BWV 851](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=988) | 平均律 I · D小调赋格 | 4 / 4 | Excerpt | Bach Gesselschaft (1866) · Mutopia 988 |
| [WTC I, Prelude VIII · BWV 853](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=563) | 平均律 I · 降E小调前奏曲 | 4 / 4 | Excerpt | Breitkopf & Hartel, 1866 · Mutopia 563 |
| [Prelude IX · BWV 854](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1791) | 平均律 I · E大调前奏曲 | 5 / 5 | Excerpt | Breitkopf & Hartel, 1866 · Mutopia 1791 |
| [WTC I, Prelude X · BWV 855](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=545) | 平均律 I · E小调前奏曲 | 4 / 5 | Excerpt | Breitkopf & Hartel, 1866 · Mutopia 545 |
| [WTC I, Fugue XVI · BWV 861](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=805) | 平均律 I · G小调赋格 | 4 / 4 | Excerpt | Bach Gesellschaft Edition (1866) · Mutopia 805 |
| [WTC I, Fugue XVII · BWV 862](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1375) | 平均律 I · 降A大调赋格 | 5 / 5 | Excerpt | Bach-Gesellschaft edition, 1866 · Mutopia 1375 |
| [WTC I, Fugue XX · BWV 865](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=807) | 平均律 I · A小调赋格 | 3 / 4 | Excerpt | Bach Gesselschaft Edition (1866) · Mutopia 807 |
| [WTC I, Fugue XXIV · BWV 869](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1563) | 平均律 I · B小调赋格 | 4 / 4 | Excerpt | Breitkopf & Härtel, 1866 · Mutopia 1563 |
| [WTC II, Prelude I · BWV 870](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2223) | 平均律 II · C大调前奏曲 | 5 / 5 | Excerpt | Bach-Gesellschaft, Leipzig: Breitkopf und Härtel, 1866 · Mutopia 2223 |
| [WTC II, Prelude VI · BWV 875](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=974) | 平均律 II · D小调前奏曲 | 5 / 5 | Excerpt | Bach Gesellschaft Ausgabe 1851-1899 Band 14 (1866) · Mutopia 974 |
| [Musicalisches Opfer, Ricercare](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=690) | 音乐的奉献 · 里切尔卡 | 1 / 3 | Excerpt | Breitkopf & Härtel, 1885 · Mutopia 690 |
| [Die Kunst der Fuge, Contrapunctus I](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=693) | 赋格的艺术 · 对位一 | 2 / 1 | Excerpt | Breitkopf & Härtel, 1885 · Mutopia 693 |
| [Sonata No. 1](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1211) | 第一钢琴奏鸣曲 | 5 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 1211 |
| [Sonata No. 5](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=778) | 第五钢琴奏鸣曲 | 5 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 778 |
| [Sonata No. 6](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=992) | 第六钢琴奏鸣曲 | 5 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 992 |
| [Sonata No. 19](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=912) | 第十九钢琴奏鸣曲 | 5 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 912 |
| [Sonata No. 20](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=776) | 第二十钢琴奏鸣曲 | 4 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 776 |
| [Sonata No. 23 “Appassionata”](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=937) | 热情奏鸣曲 · 终乐章 | 5 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 937 |
| [Six Variations](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=934) | 六首变奏曲 | 4 / 4 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 934 |
| [Sonata No. 25](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=955) | 第二十五钢琴奏鸣曲 | 4 / 5 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 955 |
| [Sonata No. 27](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=906) | 第二十七钢琴奏鸣曲 | 1 / 1 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 906 |
| [Seven Variations - Opus WoO 78](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1024) | 七首变奏曲 | 1 / 1 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 1024 |
| [Menuett Op. WoO 82](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=904) | 降E大调小步舞曲 | 3 / 1 | Excerpt | Breitkopf & Hartel (1862-1865) · Mutopia 904 |
| [Waltz No. 10](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2164) | 圆舞曲第十首 | 4 / 4 | Excerpt | Winterthur & Leipzig: J. Rieter-Biedermann c.1866 · Mutopia 2164 |
| [Après un Rêve](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=368) | 梦后 | 3 / 2 | Excerpt | Choudens, 1880 · Mutopia 368 |
| [Le pays des rêves](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1831) | 梦之乡 | 2 / 1 | Excerpt | J. Hamelle, 1885 (IMSLP) · Mutopia 1831 |
| [Les roses d’Ispahan](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1795) | 伊斯法罕的玫瑰 | 3 / 3 | Excerpt | J. Hamelle, 1885 (IMSLP) · Mutopia 1795 |
| [Ich liebe dich](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=586) | 我爱你 | 2 / 2 | Excerpt | Oliver Ditson, 1907 · Mutopia 586 |
| [Ases Tod](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=246) | 奥塞之死 | 1 / 1 | Excerpt | Kunkel Brothers 1891 - Kunkel's Musical Review, May 1893 · Mutopia 246 |
| [Troldtog (March of the Dwarfs)](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2014) | 侏儒进行曲 | 5 / 5 | Excerpt | C.F. Peters, n.d.(ca.1891) · Mutopia 2014 |
| [Sonatina in B-flat Major](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=98) | 降B大调小奏鸣曲 | 5 / 5 | Excerpt | Handel's Werke (1859) · Mutopia 98 |
| [Pineapple Rag](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1899) | 菠萝拉格 | 5 / 5 | Excerpt | Seminary Music Co., 1908. · Mutopia 1899 |
| [A Breeze From Alabama](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=485) | 来自阿拉巴马的微风 | 5 / 5 | Excerpt | Reproduction of original edition (1902) · Mutopia 485 |
| [Peacherine Rag](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=335) | 蜜桃拉格 | 5 / 5 | Excerpt | Reproduction of original edition (1901) · Mutopia 335 |
| [Search-Light Rag](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=275) | 探照灯拉格 | 5 / 5 | Excerpt | Reproduction of original edition (1907) · Mutopia 275 |
| [Solace](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=482) | 慰藉 | 5 / 5 | Excerpt | Original Manuscript (1909) · Mutopia 482 |
| [Sun Flower Slow Drag](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=465) | 向日葵慢舞 | 5 / 5 | Excerpt | Reproduction of original edition (1901) · Mutopia 465 |
| [Inquiétude](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=989) | 无词歌 · 不安 | 1 / 1 | Excerpt | Novello, Ewer & Co., ca 1880 · Mutopia 989 |
| [Lieder ohne Worte, Op.85 No.1](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1744) | 无词歌 · 梦境 | 4 / 4 | Excerpt | Breitkopf & Härtel, 1874-1877 · Mutopia 1744 |
| [Piano Sonata in C Major - KV 309](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1379) | C大调钢琴奏鸣曲 K.309 | 5 / 5 | Excerpt | Breitkopf & Hartel (1877-83) · Mutopia 1379 |
| [Piano Sonata in C Minor - KV. 457](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=356) | C小调钢琴奏鸣曲 K.457 | 4 / 5 | Excerpt | Schirmer, 1918, and Breitkopf & Härtel, 1878 · Mutopia 356 |
| [Les Tendres Plaintes](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=414) | 温柔的抱怨 | 1 / 3 | Excerpt | Durand, 1895 · Mutopia 414 |
| [Les Sauvages](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=407) | 野蛮人之舞 | 5 / 5 | Excerpt | Durand, 1895 · Mutopia 407 |
| [Tambourin](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=487) | 铃鼓舞曲 | 2 / 3 | Excerpt | Durand, 1895 · Mutopia 487 |
| [Der Wanderer](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1556) | 流浪者 | 1 / 1 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1556 |
| [Der Tod und das Mädchen](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1544) | 死神与少女 | 1 / 1 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1544 |
| [Frühlingsglaube](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1582) | 春之信念 | 4 / 4 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1582 |
| [Der Musensohn](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1558) | 缪斯之子 | 1 / 2 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1558 |
| [Lachen und Weinen](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1588) | 欢笑与哭泣 | 3 / 2 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1588 |
| [Im Frühling](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1550) | 春日 | 3 / 4 | Excerpt | Breitkopf & Härtel (1884-1897) · Mutopia 1550 |
| [Impromptu in c-moll](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1192) | C小调即兴曲 | 2 / 3 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 1192 |
| [Impromptu in Es-dur](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1551) | 降E大调即兴曲 | 5 / 5 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 1551 |
| [Impromptu in As-dur · D.899](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1552) | 降A大调即兴曲 D.899 | 5 / 5 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 1552 |
| [Impromptu in As-dur · D.935](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1195) | 降A大调即兴曲 D.935 | 3 / 2 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 1195 |
| [Impromptu in B-dur](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1721) | 降B大调即兴曲 | 5 / 5 | Excerpt | Breitkopf & Härtel, 1888 · Mutopia 1721 |
| [Kinderscenen - Glückes genug](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=372) | 幸福已足 | 5 / 4 | Excerpt | Leichte Stucke, 1900 · Mutopia 372 |
| [Widmung](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=588) | 献词 | 3 / 3 | Excerpt | The University Society, 1909 · Mutopia 588 |
| [Ich grolle nicht](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=309) | 我不怨恨 | 2 / 2 | Excerpt | Breitkopf & Härtel, 1882 · Mutopia 309 |
| [Morning Prayer](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2032) | 晨祷 | 1 / 2 | Excerpt | Schirmer, 1904 · Mutopia 2032 |
| [Old French Song](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2080) | 古老的法国歌 | 2 / 2 | Excerpt | Schirmer, 1904 · Mutopia 2080 |
| [Spanish Fandango](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=2036) | 西班牙凡丹戈 | 3 / 5 | Excerpt | J. Church & Co. version, 1882 · Mutopia 2036 |
| [Banza-Bushi](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1759) | 万岁调 | 4 / 2 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1759 |
| [Umewa Saitaka](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1762) | 梅花开了吗 | 2 / 1 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1762 |
| [Chidori Meimei](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1765) | 千鸟 | 3 / 2 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1765 |
| [Soushi-Bushi](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1768) | 壮士调 | 4 / 3 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1768 |
| [Gonbe ga Tanemaku](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1961) | 权兵卫播种 | 3 / 2 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1961 |
| [O-Edo-Nihonbashi](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1963) | 大江户日本桥 | 3 / 2 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1963 |
| [Riukiu-Bushi](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1965) | 琉球调 | 4 / 2 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1965 |
| [Inshu-Inaba](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1967) | 因州因幡 | 5 / 4 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1967 |
| [Kappore](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1968) | 活惚舞 | 4 / 5 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1968 |
| [Kuro-Kami](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1972) | 黑发 | 1 / 1 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1972 |
| [Otsue-Bushi](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1978) | 大津绘调 | 2 / 3 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1978 |
| [Gosho no Oniwa](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1982) | 御所庭院 | 2 / 2 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1982 |
| [Echigo Jishi](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1985) | 越后狮子 | 2 / 3 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1985 |
| [Fuku-Ju-So](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1987) | 福寿草 | 2 / 3 | Excerpt | Nagai, Iwai and Obata, Kenhachiro, "Seiyo gakufu Nihon zokkyokushu", pub. Miki Shoten, Osaka, 1895. English title, "A Collection of Japanese Popular Music." · Mutopia 1987 |
| [St Columba](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=526) | 圣科伦巴 | 1 / 1 | Excerpt | Book of Common Praise, 1906 · Mutopia 526 |
| [Austria](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=522) | 皇帝颂 | 2 / 1 | Excerpt | Book of Common Praise, 1908, number 280 · Mutopia 522 |
| [Nearer My God to Thee](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1034) | 更近我主 | 1 / 1 | Excerpt | Cleveland: S. Brainard's Sons, 1883. Plate 15707-5 · Mutopia 1034 |
| [Abenddämmerung](https://imslp.org/wiki/Special:ReverseLookup/81909) | 暮色 | 3 / 3 | Excerpt | Op.49, B&H 1926–27, J.B.148 · IMSLP 81909 · OpenScore lc4978492 |
| [Abschied](https://imslp.org/wiki/Special:ReverseLookup/60828) | 告别 | 4 / 3 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc4978506 |
| [Wohin?](https://imslp.org/wiki/Special:ReverseLookup/03233) | 往何处去 | 4 / 4 | Excerpt | Die schöne Müllerin D.795, B&H 1895, F.S.790–809 · IMSLP 03233 · OpenScore lc4982535 |
| [Des Baches Wiegenlied](https://imslp.org/wiki/Special:ReverseLookup/03233) | 小溪的摇篮曲 | 1 / 2 | Excerpt | Die schöne Müllerin D.795, B&H 1895, F.S.790–809 · IMSLP 03233 · OpenScore lc4985931 |
| [Des Müllers Blumen](https://imslp.org/wiki/Special:ReverseLookup/03233) | 磨坊主的花 | 3 / 4 | Excerpt | Die schöne Müllerin D.795, B&H 1895, F.S.790–809 · IMSLP 03233 · OpenScore lc4985932 |
| [Ungeduld](https://imslp.org/wiki/Special:ReverseLookup/03233) | 焦急 | 4 / 4 | Excerpt | Die schöne Müllerin D.795, B&H 1895, F.S.790–809 · IMSLP 03233 · OpenScore lc4985951 |
| [Die Taubenpost](https://imslp.org/wiki/Special:ReverseLookup/60828) | 信鸽 | 1 / 1 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc4985962 |
| [Am Meer](https://imslp.org/wiki/Special:ReverseLookup/60828) | 海滨 | 1 / 1 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc4985965 |
| [Frühlingssehnsucht](https://imslp.org/wiki/Special:ReverseLookup/60828) | 春之渴望 | 1 / 1 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc4985999 |
| [Intermezzo · Schumann](https://imslp.org/wiki/Special:ReverseLookup/270920) | 间奏曲 | 3 / 3 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc4987618 |
| [Mondnacht](https://imslp.org/wiki/Special:ReverseLookup/270920) | 月夜 | 2 / 2 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc4987640 |
| [Schöne Fremde](https://imslp.org/wiki/Special:ReverseLookup/270920) | 美丽的异乡 | 2 / 3 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc4987650 |
| [Auf einer Burg](https://imslp.org/wiki/Special:ReverseLookup/270920) | 古堡上 | 1 / 1 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc4987658 |
| [Zwielicht](https://imslp.org/wiki/Special:ReverseLookup/270920) | 暮光 | 1 / 1 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc4987672 |
| [Frühlingsnacht](https://imslp.org/wiki/Special:ReverseLookup/270920) | 春夜 | 5 / 4 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc4987677 |
| [Das Wandern](https://imslp.org/wiki/Special:ReverseLookup/03233) | 流浪 | 4 / 4 | Excerpt | Die schöne Müllerin D.795, B&H 1895, F.S.790–809 · IMSLP 03233 · OpenScore lc5004731 |
| [Gute Nacht](https://imslp.org/wiki/Special:ReverseLookup/60822) | 晚安 | 3 / 3 | Excerpt | Winterreise D.911, B&H 1895, F.S.878–904 · IMSLP 60822 · OpenScore lc5015378 |
| [Auf dem Flusse](https://imslp.org/wiki/Special:ReverseLookup/60822) | 河上 | 3 / 2 | Excerpt | Winterreise D.911, B&H 1895, F.S.878–904 · IMSLP 60822 · OpenScore lc5015410 |
| [Die Wetterfahne](https://imslp.org/wiki/Special:ReverseLookup/60822) | 风向标 | 3 / 4 | Excerpt | Winterreise D.911, B&H 1895, F.S.878–904 · IMSLP 60822 · OpenScore lc5015435 |
| [Wasserfluth](https://imslp.org/wiki/Special:ReverseLookup/60822) | 泪洪 | 4 / 4 | Excerpt | Winterreise D.911, B&H 1895, F.S.878–904 · IMSLP 60822 · OpenScore lc5016512 |
| [Morgengruß](https://imslp.org/wiki/Special:ReverseLookup/03233) | 早安 | 2 / 3 | Excerpt | Die schöne Müllerin D.795, B&H 1895, F.S.790–809 · IMSLP 03233 · OpenScore lc5025982 |
| [Liebesbotschaft](https://imslp.org/wiki/Special:ReverseLookup/60828) | 爱的信使 | 3 / 4 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc5077744 |
| [In der Fremde I](https://imslp.org/wiki/Special:ReverseLookup/270920) | 在异乡 | 1 / 1 | Excerpt | Liederkreis Op.39, B&H 1885, R.S.127 · IMSLP 270920 · OpenScore lc5080752 |
| [Das Fischermädchen](https://imslp.org/wiki/Special:ReverseLookup/60828) | 渔家女 | 4 / 2 | Excerpt | Schwanengesang D.957, B&H 1895, F.S.920–933 · IMSLP 60828 · OpenScore lc5098612 |
| [Chanson d’avril](https://imslp.org/wiki/Special:ReverseLookup/342985) | 四月之歌 | 3 / 3 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6877413 |
| [Le matin](https://imslp.org/wiki/Special:ReverseLookup/342985) | 清晨 | 2 / 1 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6877530 |
| [Vieille chanson · Bizet](https://imslp.org/wiki/Special:ReverseLookup/342985) | 古老的歌 | 2 / 2 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6877589 |
| [Adieux de l’hôtesse arabe](https://imslp.org/wiki/Special:ReverseLookup/342985) | 阿拉伯女主人的告别 | 2 / 1 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6878940 |
| [Pastorale](https://imslp.org/wiki/Special:ReverseLookup/342985) | 牧歌 | 1 / 1 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6898041 |
| [Berceuse · Bizet](https://imslp.org/wiki/Special:ReverseLookup/342985) | 摇篮曲 · 比才 | 3 / 2 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6901078 |
| [La chanson du fou](https://imslp.org/wiki/Special:ReverseLookup/342985) | 疯人之歌 | 1 / 1 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6901197 |
| [Après l’hiver](https://imslp.org/wiki/Special:ReverseLookup/342985) | 冬去之后 | 3 / 1 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6902615 |
| [Je n’en dirai rien!](https://imslp.org/wiki/Special:ReverseLookup/342985) | 我什么也不说 | 1 / 2 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6905092 |
| [L’esprit saint](https://imslp.org/wiki/Special:ReverseLookup/342985) | 圣灵 | 3 / 3 | Excerpt | 20 Mélodies, Choudens 1873, A.C.2485–86 · IMSLP 342985 · OpenScore lc6906944 |
