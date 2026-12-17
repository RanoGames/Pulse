const $=sel=>document.querySelector(sel)
const {rows,statuses,stages,shots,images,perf}=JSON.parse($('#data').textContent)
$('#data').remove()
const count=(f)=>rows.filter(f).length
const key=i=>String(i+1).padStart(2,'0')
const chip=(label,i,total)=>`<button class="chip" data-s="${i}">${i>=0?'<i></i>':''}${label}<b>${total}</b></button>`
const chips=statuses.map((s,i)=>chip(s,i,count(r=>r[1]===i))).join('')
$('.signals').innerHTML=chips
$('.filterchips').innerHTML=chip('Все',-1,rows.length)+chips
const pageIds=['route','inventory','design','plan','study']
let step=1,filter=-1
const activate=id=>{
  pageIds.forEach(section=>$('#'+section).hidden=section!==id)
  for(const a of document.querySelectorAll('nav a')){
    if(a.hash==='#'+id)a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
}
function go(id){
  if(location.hash!=='#'+id)history.pushState(null,'','#'+id)
  activate(id)
  window.scrollTo(0,0)
}
document.querySelectorAll('nav a').forEach(a=>a.onclick=e=>{if(!e.metaKey&&!e.ctrlKey){e.preventDefault();go(a.hash.slice(1))}})
function route(){activate(pageIds.includes(location.hash.slice(1))?location.hash.slice(1):'route')}
window.onpopstate=route
route()
window.addEventListener('load',()=>{if(location.hash)window.scrollTo(0,0)})
const rail=$('.rail')
rail.innerHTML=stages.map((s,i)=>`<button data-index="${i}"><b>${key(i)}</b>${s[0]}</button>`).join('')
const shot=(id,caption)=>`<button class="shot" data-image="${id}" aria-label="Увеличить снимок"><img src="${images[id]}" alt="${caption}"><span aria-hidden="true">⤢</span></button>`
function entry(i){
  const [name,title,goal,path,seen,risk,next,img,caption]=stages[i]
  return `<article class="paper"><figure>${shot(img,caption)}<figcaption class="caption">${caption}${i===0?'<button class="textLink" data-image="welcome">Первый экран ↗</button>':''}</figcaption></figure>
  <div class="insight"><div class="kicker">Этап ${key(i)} / 08 · ${name}</div>
  <h2>${title}</h2><p>${goal}</p><p class="path">${path}</p>
  <p><b>Что есть.</b> ${seen}</p><p><b>Риск.</b> ${risk}</p><p><b>Следующий шаг.</b> ${next}</p>
  <div class="footline"><button class="textLink" data-stage="${i}">Функции этапа · ${count(r=>r[0]===i)} ↗</button><button class="textLink" data-next="${(i+1)%8}">${i===7?'К началу':'Дальше · '+stages[i+1][0]} →</button></div></div></article>`
}
function show(i){
  step=i
  Array.from(rail.children).forEach((el,j)=>el.setAttribute('aria-pressed',j===i))
  $('#step').innerHTML=entry(i)
}
show(step)
$('.risks').innerHTML=[
  [1,'Порядок рекомендаций','Выяснить, почему человек доверяет первой карточке и что для него означает совпадение.'],
  [3,'Разные виды прогресса','Попросить объяснить, что даёт задание в городе и что влияет на рейтинг.'],
  [6,'Доступ работодателя','Проверить, сможет ли студент заранее назвать получателя, объём данных и способ отзыва.']
].map(([i,title,text])=>`<button data-jump="${i}"><span class="kicker">${key(i)} · ${stages[i][0]} ↗</span><h3>${title}</h3><p>${text}</p></button>`).join('')
const category=$('#category'),query=$('input[type=search]')
const groups=stages.concat([['Весь продукт']])
category.innerHTML='<option value="-1">Все этапы</option>'+groups.map((s,i)=>`<option value="${i}">${s[0]}</option>`).join('')
const norm=t=>t.toLocaleLowerCase('ru').replaceAll('ё','е')
function inventory(all=false){
  const found=rows.filter(([i,s,n,d,src])=>all||((filter<0||filter===s)&&(category.value==='-1'||+category.value===i)&&
    norm([groups[i][0],n,d,src,statuses[s]].join(' ')).includes(norm(query.value.trim()))))
  document.querySelectorAll('.filterchips .chip').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===filter))
  $('#counter').textContent=found.length?'Показано '+found.length+' из '+rows.length:'Совпадений нет. Измени запрос или сбрось фильтры.'
  $('.index').innerHTML=found.map(([i,s,n,d,src])=>`<article class="entry"><div>${i===8?'<div class="kicker">Весь продукт</div>':'<button class="kicker" data-jump="'+i+'">'+key(i)+' · '+groups[i][0]+' ↗</button>'}<h3>${n}</h3></div>
    <div class="tag" data-s="${s}"><i></i>${statuses[s]}</div><div><p>${d}</p><div class="source">${src.split(' ').map(s=>s.replace('@','frontend/src/')).join(' · ')}</div></div></article>`).join('')
}
function reset(i=-1,s=-1){filter=s;category.value=String(i);query.value='';inventory()}
$('#reset').onclick=()=>reset()
query.oninput=category.onchange=()=>inventory()
inventory()
const pick=$('#screen')
pick.innerHTML=shots.map(([k,label])=>`<option value="${k}">${label}</option>`).join('')
function pair(){
  const k=pick.value
  $('#pair').innerHTML=['Классика','Liquid Glass 80%'].map((name,i)=>`<figure><h3>${name}</h3>${shot((i?'glass-':'classic-')+k,pick.selectedOptions[0].text+' · '+name)}</figure>`).join('')
}
pick.onchange=pair
function flip(n){pick.selectedIndex=(pick.selectedIndex+shots.length+n)%shots.length;pair()}
$('#prev').onclick=()=>flip(-1)
$('#next').onclick=()=>flip(1)
pair()
const table=arr=>arr.map(r=>'<div>'+r.map(s=>'<span>'+s+'</span>').join('')+'</div>').join('')
$('.bench').innerHTML='<p><b>Скорость переходов в одном локальном прогоне.</b> По десять переходов в каждой теме. Измерена задержка зарегистрированного клика и медиана самого длинного интервала между кадрами в первые 550 мс после перехода.</p>'+
table([['Наблюдение','Классика','Стекло'],...perf])+'<p>В этом прогоне первая загрузка ИИ заметнее повторной в обеих темах. Эти цифры относятся к одному автоматизированному прогону. Чтобы сравнить темы на разных ПК, нужно повторить сценарий с чистым кэшем, меняя порядок тем.</p><div class="source">qa/window-perf.mjs · Chromium · 1440 × 900</div>'
const roadmap=[
 ['Перед показом','Путь без тупиков',[
  ['Объяснить две рекомендации','У каждой роли есть понятное основание. Участник объясняет порядок и различает совпадение по тесту и прогресс обучения.'],
  ['Связать шаги с продолжением','В конце трёх шагов студент видит следующий доступный материал из каталога, понимает, что можно отметить, и возвращается к нужной профессии.'],
  ['Провести показ на чистом профиле','Проверить обе темы, фон первого входа, доступность ссылок и порядок возврата. До публичной ссылки подтвердить домен, HTTPS и версию приложения.']]],
 ['Перед пилотом','Доверие и данные',[
  ['Согласовать одно объяснение прогресса','После практики студент видит, где учтён результат. В описании отдельно указаны опыт, серия, шаги и рейтинговые баллы.'],
  ['Проверить портфолио с разрешением','На тестовом репозитории подтвердить автора. При отдельном согласии проверить ответ GigaChat, признак генерации и число использованных фрагментов кода. Сохранить повторно и проверить отсутствие второго бонуса.'],
  ['Пройти путь кандидата вместе с HR','Убедиться, что без согласия профиль закрыт. После разрешения HR видит только согласованные данные, после отзыва доступ прекращается. Отдельно проверить частичное соответствие и письмо.'],
  ['Повторить парное исследование','Сохранить обе попытки каждого участника. Проверить восстановление по выгрузке и отдельно зафиксировать все случаи помощи.']]],
 ['После пилота','Расширение продукта',[
  ['Синхронизация и честный рейтинг','Определить, какая часть практики переносится между устройствами. До сравнения с реальными людьми проверить правила пересчёта и повторных действий.'],
  ['Согласовать масштаб','Обсудить отдельные кабинеты партнёров, связи профессий и нативные приложения после результатов пилота. Развитие города и короткие ролики остаются отдельными идеями.']]]
]
$('#roadmap').innerHTML=roadmap.map(([time,name,items],i)=>`<article class="panel road"><div><div class="kicker">0${i+1} · ${time}</div><h3>${name}</h3></div><div>${items.map(([t,d])=>`<div class="item"><b>${t}</b><p>${d}</p></div>`).join('')}</div></article>`).join('')
$('#protocol').innerHTML=table([
 ['Нейтральное задание','Признак успеха'],
 ['Выбери первую стажировку. Что будешь делать сегодня?','Называет роль, объясняет её через свой интерес и открывает подходящий материал без помощи.'],
 ['Ты изучаешь дизайн и Python. Покажи, что ты уже умеешь в Python и что сделал всего.','Находит планету, общую сводку и отличает процент совпадения от процента выполненных шагов.'],
 ['Выполни задачу в городе и расскажи, что изменилось.','Различает опыт, серию и рейтинг. Объясняет, что сохранится на другом устройстве.'],
 ['Спроси совета по одному направлению. Затем начни обсуждение без прошлых данных.','Выбирает только нужный контекст, находит новый чат и возвращается к старому.'],
 ['Добавь проект. Объясни, кто его оценил и за что даны баллы.','Отличает самооценку, правила сервера и отчёт модели. Не оставляет случайного разрешения на отправку кода.'],
 ['Откликнись с письмом на учебную вакансию. Передумай и отзови доступ.','До отправки понимает видимость профиля. Находит отклик и отдельно управляет доступом. HR проверяет результат.']
])
const zoom=$('#zoom')
zoom.querySelector('button').onclick=()=>zoom.close()
zoom.onclick=e=>{if(e.target===zoom)zoom.close()}
document.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  const d=b.dataset
  if('image' in d){
    const text=b.querySelector('img')?.alt??'Первый экран'
    zoom.querySelector('strong').textContent=text
    zoom.querySelector('img').src=images[d.image]
    zoom.querySelector('img').alt=text
    zoom.showModal()
  }
  if('index' in d)show(+d.index)
  if('next' in d||'jump' in d){
    go('route');show(+(d.next??d.jump));rail.scrollIntoView({block:'start'});rail.children[step].focus({preventScroll:true})
  }
  if('stage' in d){reset(+d.stage);go('inventory')}
  if('s' in d){
    if(b.closest('.signals')){reset(-1,+d.s);go('inventory')}
    else{filter=+d.s;inventory()}
  }
}
$('#download').onclick=()=>{
  const header='Код участника;Порядок;Сценарий;Задание;Устройство;Тема;Время в секундах;Выполнено;Обоснование;Первый шаг;Помощь;Сбой;Удобство от 1 до 5;Комментарий;Исключение из расчёта'
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff',header,'\r\n'],{type:'text/csv;charset=utf-8'}))
  a.download='Pulse-UX-test.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
$('#print').onclick=()=>window.print()
window.onbeforeprint=()=>{$('#step').innerHTML=stages.map((_,i)=>entry(i)).join('');inventory(true)}
window.onafterprint=()=>{show(step);inventory()}
