import {Builder} from '../CityMesh'
import {person} from '../CityBusModels'
import type {Itinerary} from './Routes'

export const dataRoutes:Record<number,Itinerary>={
  1:{names:['Сцена колледжа','Музыкальная школа','Вход в колледж'],stops:'1110012220',traffic:'bus',changes:[
    'В репетиционном зале зажёгся свет','У школы появились футляры музыкантов','У входа собрались участники оркестра',
    'На сцене раздвинулся занавес','Включилась подсветка колонок','Музыканты вышли из школы',
    'У колледжа ждут новые слушатели','На входе расстелили красную дорожку','Открылась боковая дверь','Зрители заняли последние места']},
  2:{names:['Пекарня','Киоск у вокзала','Склад отгрузки'],stops:'1102010222',traffic:'van',changes:[
    'В киоске включились пять огней заказов','Отменённый заказ погас','На конвейер вышел ещё один лоток',
    'Два адреса получили разные цвета','На прилавке светятся пять секций','В киоске приняли новый заказ',
    'На прилавке светятся семь секций','У парка появилась вторая коробка','Обе полосы отгрузки готовы','Коробки отправились к машинам']},
  3:{names:['Колесо обозрения','Ворота парка','Управление парка'],stops:'1112021002',traffic:'tram',changes:[
    'Часы у входа пошли','Двойная отметка на турникете исчезла','Индикатор ошибок сменился зелёным',
    'В управлении открыли три окна наблюдения','У колеса виден час пик','Подсвечена необычно долгая поездка',
    'К очереди подошёл сотрудник','У колеса открылась вторая касса','Столбец ожидания стал ниже','В календаре загорелись три смены']},
  4:{names:['Площадь фонтанов','Насосная станция','Зал обработки данных'],stops:'1201210220',traffic:'robot',changes:[
    'Вода пошла по двум каналам','Стойки соединились общей линией','Струи поднялись выше',
    'На втором канале виден пропуск','Повторный сигнал исчез','Три насоса работают вместе',
    'На чаше зажглась ещё пара огней','Пропуск в средней стойке заполнен','Включилась выдача данных на площадь','Струи движутся в одном ритме']},
  5:{names:['Прокат у сцены','Вход в амфитеатр','Бюро прогнозов'],stops:'1102221201',traffic:'bike',changes:[
    'У входа обозначили очередь проката','Над кассой зажглась афиша','На стойке добавился велосипед',
    'В бюро появился первый прогноз','На стенде видны два типа вечеров','Модель разделилась на две ветви',
    'Оба табло готовы к премьере','Меньшая ошибка отмечена зелёным','Включены 14 отметок спроса','Четыре сигнала указывают на нехватку']},
  11:{names:['Портовый кран','Торговый ряд','Аллея огней'],stops:'1110221002',traffic:'van',changes:[
    'Лавка выставила плитки ЛУЧ','На рынке открылась вторая лавка','На прилавках отмечены ближайшие цены',
    'Кран поднял бирюзовый груз','На аллее светятся четыре плитки','Вся дорожка из пяти плиток зажглась',
    'К торговому ряду подошёл покупатель','В порту видны четыре цены','Зажглась девятая метка на табло','По новой аллее гуляют горожане']},
  25:{names:['Мастерская змеев','Банк звёзд','Склад материалов'],stops:'1022211110',traffic:'taxi',changes:[
    'Банк открыл приёмную','На столе мастера горят две звезды','Склад сменил красную печать на зелёную',
    'На склад привезли ткань и рейки','Выделен запас мастерской','В зале совета зажёгся свет',
    'Для трёх ярмарок открыты три окошка','Второе окно отмечено красным','После сверки все окна светятся зелёным','В небо поднялся четвёртый змей']},
  35:{names:['Камера хранения','Вестибюль вокзала','Служба бронирования'],stops:'1001120021',traffic:'tram',changes:[
    'Открыт первый терминал','Открылась дверца ячейки','На шкафах зажглись новые индикаторы',
    'На терминале появился талон','Второму туристу открыли соседнее окно','Один талон остался на месте двух',
    'Снова загорелись свободные ячейки','Дверца с багажом закрылась','Оба табло показывают один цвет','Путешественники отправились на перрон']},
  36:{names:['Кинотеатр на крыше','Билетная касса','Прокат оборудования'],stops:'0122101220',traffic:'van',changes:[
    'Открыт первый ряд кресел','Заработала касса','Для сеанса подготовили экран и проектор',
    'Привезли воду для зрителей','Вход в кинотеатр открыт','На крыше стало больше зрителей',
    'Через вход проходят гости','Ящики отправились на показ','На складе сверили три расхода','Все зрители заняли места']},
}

const {sin,cos,PI}=Math
const wood='#cc824d',teal='#26cab2',red='#ff5a52',gold='#ffb434',plum='#a16bd7',navy='#253762',stone='#6277ae',cream='#ffedcd'
const mint='!#70ffe1',rose='!#ff5e7c',sun='!#ffcf53',blue='!#7fcaff',pearl='!#ffefbf'
const shade=[red,gold,teal,plum,stone],side=[-1,1]
const dot=(g:Builder,x:number,y:number,z:number,r:number,c:string)=>g.ball([x,y,z],[r,r,r],c,6)

// Street furniture shares one scale. Windows and entrances depend on the
// actual finished mission, including when a player returns to an old site.
function front(g:Builder,accent:string,n:number){
  g.box([0,1.52,-1.763],[8.46,3.04,2.204],accent,.116)
  g.box([0,3.071,-1.761],[8.684,.227,2.331],cream,.068)
  g.box([0,3.229,-1.781],[8.119,.174,1.876],navy,.043)
  g.box([0,2.943,-.636],[8.1,.056,.055],sun)
  for(const s of side){
    for(let i=0;i<3;i++){
      const x=s*(1.346+1.053*i)
      g.box([x,1.726,-.607],[.934,1.346,.156],navy,.053)
      g.box([x,1.726,-.507],[.76,1.159,.062],i<n?pearl:stone)
      g.box([x,1.864,-.459],[.76,.062,.047],navy)
      g.box([x,1.054,-.514],[1,.157,.396],cream)
    }
    g.box([s*4.039,1.411,-.606],[.217,2.798,.222],cream)
  }
  g.box([0,1.044,-.574],[1.613,2.088,.256],navy)
  g.box([0,2.253,-.373],[1.975,.243,.934],accent,.073)
  g.box([0,2.269,.095],[1.788,.061,.043],n?mint:rose)
  for(const s of side)g.box([s*(n?.663:.342),.923,-.399],[n?.191:.632,1.816,.055],stone)
}
function windowShop(g:Builder,c:string,on:boolean){
  g.box([0,1.11,-1.655],[3.395,2.22,2.123],c,.134)
  g.box([0,1.285,-.564],[2.99,1.313,.095],navy)
  g.box([0,1.239,-.492],[2.709,.994,.059],on?pearl:stone)
  g.box([0,.486,-.285],[3.32,.972,.86],navy,.055)
  g.box([0,.954,-.252],[3.413,.101,1.02],cream)
  const roof=g.group([0,2.194,-1.44],[.139,0,0])
  for(let i=-4;i<=4;i++){
    const color=i%2?cream:c
    roof.box([i*.419,0,0],[.419,.156,2.87],color)
    roof.box([i*.419,-.144,1.391],[.417,.257,.152],color)
  }
}
function clock(g:Builder,x:number,y:number,z:number,t?:number){
  const k=g.group([x,y,z],[-.215,0,0])
  if(t===undefined){
    const face=k.group([0,0,0],[PI/2,0,0])
    face.cyl([0,0,0],.728,.728,.178,navy,16)
    face.cyl([0,.092,0],.623,.623,.057,pearl,16)
    for(let j=0;j<12;j++)dot(k,.532*sin(j*PI/6),.532*cos(j*PI/6),.133,.033,navy)
  }else{
    for(const f of [.441,1])k.beam([0,0,.142],[.489*f*sin(t*f),.489*f*cos(t*f),.142],.05,navy,5)
  }
}
function crate(g:Builder,x:number,y:number,z:number,c:string){
  g.box([x,y+.293,z],[.903,.586,.729],c,.062)
  g.box([x,y+.503,z],[.921,.067,.75],cream)
  g.box([x,y+.282,z+.368],[.366,.172,.028],pearl)
}
function pines(g:Builder,h:number){
  for(const s of side){
    const p=g.group([4.391*s,0,.212],[0,0,0],h)
    p.cyl([0,.232,0],.393,.499,.464,navy,8)
    p.cyl([0,.59,0],.101,.086,.546,'#b36333',6)
    for(let i=0;i<3;i++)p.cyl([0,1+i*.462,0],.59-i*.094,.031,.955,i===1?'#47bc7c':'#248982',8)
  }
}
function gate(g:Builder,x:number,lit:boolean){
  for(const s of side){
    g.box([x+s*.563,.42,.865],[.172,.84,.948],stone,.049)
    g.box([x+s*.563,.879,.865],[.193,.084,.631],lit?mint:rose)
  }
  if(!lit)g.box([x,.69,.965],[1.13,.102,.107],red)
}
function cart(g:Builder,x:number,c:string){
  g.box([x,.189,1.33],[1.178,.122,.863],stone)
  for(const d of side)for(const e of side)g.group([x+d*.381,.132,1.33+e*.414],[PI/2,0,0]).cyl([0,0,0],.126,.126,.115,navy,7)
  crate(g,x,.249,1.33,c)
}
function walk(g:Builder,t:number,id:number,z:number,from=-4.442,to=4.442){
  const u=(t*.137+id*.43)%2
  const x=from+(to-from)*(u<1?u:2-u),direction=(u<1?1:-1)*Math.sign(to-from)
  const p=g.group([x,.024,z],[0,direction*PI/2,0])
  person(p,id,sin(t*9.15+id))
}
function crowd(g:Builder,count:number,x:number,z:number,gap=.571){
  for(let i=0;i<count;i++)person(g.group([x+i*gap,0,z],[0,PI+.147*sin(i*3),0]),i+1,0)
}
function badges(g:Builder,colors:string[],y:number,z:number){
  colors.forEach((c,i)=>{
    const x=(i-(colors.length-1)/2)*1.417
    g.box([x,y,z],[1.133,.667,.163],navy,.038)
    g.box([x,y,z+.09],[.923,.487,.062],c)
  })
}
function racks(g:Builder,n:number,c:string){
  for(let i=-1;i<=1;i++){
    const x=i*2.636
    g.box([x,1.434,-1.674],[2.14,2.868,1.72],stone,.151)
    g.box([x,1.461,-.783],[1.844,2.465,.156],navy)
    for(let j=0;j<5;j++){
      g.box([x,2.342-.446*j,-.673],[1.489,.278,.102],j<n?c:stone)
    }
  }
}
function star(g:Builder,x:number,y:number,z:number,size:number){
  const point=(i:number):[number,number,number]=>{
    const a=PI*i/5,r=i%2?size*.51:size
    return [x+r*sin(a),y+r*cos(a),z]
  }
  for(let i=0;i<10;i++)g.tri(point(i),point(i+1),[x,y,z+.18],i%2?sun:gold)
}

function buildings(g:Builder,id:number,site:number,n:number){
  const first=site===1
  if(id===1){
    if(first){
      front(g,teal,n>=1?3:0)
      for(const s of side){
        const note=g.group([s*2.519,3.575,-1.421],[0,0,-.116])
        note.ball([0,0,0],[.345,.205,.152],sun,7)
        note.box([.252,.408,0],[.108,.908,.098],sun)
        note.box([.467,.856,0],[.513,.128,.138],sun)
      }
      if(n>=2)for(let i=0;i<4;i++){
        const c=g.group([-3.612+.545*i,0,.313],[0,0,.091])
        c.box([0,.447,0],[.391,.829,.288],navy,.093)
        c.box([0,.842,0],[.143,.433,.138],navy)
        c.box([0,.541,.153],[.283,.078,.031],sun)
      }
      if(n>=3)crowd(g,n<6?6:3,.387,.463)
    }else{
      front(g,red,n>=7?3:1)
      for(const x of [-3.881,-1,1,3.881]){
        g.cyl([x,1.486,-.159],.164,.144,2.973,cream,9)
        g.cyl([x,.137,-.159],.267,.236,.274,gold,9)
      }
      g.box([0,3.053,-.08],[8.332,.323,1.66],cream,.068)
      for(let i=-6;i<=6;i++)dot(g,i*.612,3.038,.763,.083,sun)
      if(n>=7)crowd(g,4,-3.491,.828)
      if(n>=8)g.box([2.382,.023,.898],[1.37,.046,2.948],red)
      g.box([2.382,1.012,-.301],[1.441,2.024,.185],navy)
      for(const s of side)g.box([2.382+s*(n>=9?.707:.352),.945,-.18],[n>=9?.114:.669,1.889,.102],n>=9?mint:wood)
    }
  }else if(id===2){
    if(first){
      windowShop(g.group([-2.131,0,0]),red,n>=1)
      windowShop(g.group([2.131,0,0]),teal,n>=6)
      const count=n>=2?4:n===1?5:0
      for(let i=0;i<5;i++){
        dot(g,-3.213+.54*i,1.247,-.12,.154,i<count?sun:stone)
        if(i<3||n>=6)g.ball([1.101+.5*i,1.117,-.165],[.225,.133,.188],gold,6)
      }
    }else{
      for(const s of side){
        const x=s*2.121
        g.box([x,1.331,-1.745],[3.869,2.662,2.139],stone,.096)
        g.box([x,1.08,-.611],[3.047,2.169,.107],navy)
        g.box([x,2.458,-.606],[3.321,.293,.224],n>=4?(s<0?blue:sun):navy)
        for(let i=0;i<4;i++)g.box([x,1.488+i*.168,-.494],[2.975,.132,.168],cream)
        g.box([x,.102,.774],[2.909,.204,2.77],navy)
        for(let j=0;j<12;j++)g.box([x,.217,-.475+j*.222],[2.566,.026,.172],stone)
        for(const d of side)g.box([x+d*1.382,.224,.774],[.08,.058,2.758],n>=9?mint:rose)
        if(n<10){
          crate(g,x-.544,.23,.113,s<0?stone:gold)
          if(s>0&&n>=8)crate(g,x+.544,.23,.113,gold)
        }
      }
    }
  }else if(id===3){
    if(first){
      pines(g,.987)
      for(const x of [-3.59,3.59])g.cyl([x,1.672,-1.125],.231,.173,3.344,teal)
      g.box([0,3.012,-1.125],[7.637,.745,.561],red,.118)
      clock(g,0,3.135,-.665)
      for(const s of side)for(let i=0;i<4;i++)dot(g,s*(1.105+.675*i),3.04,-.812,.112,n>=1?sun:stone)
      for(let i=-1;i<=1;i++)gate(g,i*2.125,i===0?n>=3:true)
      for(const x of [-1.4,0,1.4])g.cyl([x,2.424,-1.157],.04,.04,.858,stone,6)
      badges(g,[n>=2?mint:rose,n>=2?navy:rose,n>=3?mint:rose],1.998,-1.155)
      crowd(g,3,-2.764,-.394,.603)
    }else{
      front(g,plum,n>=4?3:0)
      const p=g.group([0,0,-.377])
      badges(p,n>=10?[mint,mint,mint]:[stone,stone,stone],3.618,-.514)
      for(let i=0;i<5;i++){
        const h=[8,9,10,11,32][i]*.072
        g.box([i*.723-3.314,h/2,.67],[.552,h,.597],i===4&&n>=6?rose:gold)
      }
      pines(g,.862)
    }
  }else if(id===4){
    if(first){
      for(let i=0;i<3;i++){
        const x=(i-1)*2.788,on=i<2?n>=1:n>=6,missing=i===1&&n>=4&&n<6
        g.cyl([x,1.152,-1.343],.968,.947,2.304,stone,12)
        for(const y of [.135,1.971,2.338])g.cyl([x,y,-1.343],1,1,.162,navy,12)
        g.cyl([x,2.638,-1.343],.855,.354,.477,teal,12)
        g.cyl([x,2.959,-1.343],.328,.328,.315,missing?rose:on?mint:navy,10)
        g.beam([x,.376,-.648],[x,.376,1.223],.203,teal,8)
        g.box([x,.143,1.11],[.733,.286,.448],stone)
      }
    }else{
      racks(g,n>=2?5:0,blue)
      for(const s of side)g.beam([0,1.843,-1.366],[s*2.534,1.843,-1.366],.132,n>=2?mint:navy,6)
      if(n>=2&&n<8)g.box([0,1.449,-.604],[1.506,.314,.058],rose)
      for(let i=0;i<2;i++)g.box([-3+.811*i,3.083,-1.301],[.592,.462,.585],i===0?sun:n>=5?navy:rose,.073)
      g.box([2.627,3.058,-1.281],[1.893,.32,.56],n>=9?mint:navy)
    }
  }else if(id===5){
    if(first){
      for(const x of [-3.395,3.395]){
        const s=Math.sign(x)
        g.box([x,1.548,-1.681],[1.477,3.096,1.964],plum,.074)
        for(let i=0;i<3;i++){
          const p=g.group([x,.592+i*.937,-.631],[PI/2,0,0])
          p.cyl([0,0,0],.405,.405,.168,navy,12)
          p.cyl([0,.094,0],.23,.23,.09,n>=7?mint:s<0?blue:stone,12)
        }
      }
      g.box([0,1.684,-1.743],[5.41,3.362,1.433],navy)
      for(let j=0;j<7;j++){
        const h=.5+.51*(1+sin(j*3.874))
        g.box([(j-3)*.661,1.222+h/2,-.982],[.431,h,.144],n>=2?[rose,blue,sun][j%3]:stone)
      }
      for(const x of [-1.262,1.262]){
        g.box([x,3.056,-.946],[2.253,.437,.212],n>=7?mint:stone)
        gate(g,x,n>=1)
      }
      if(n>=1)crowd(g,4,-.823,-.142,.543)
      if(n>=10)for(let j=0;j<4;j++)dot(g,(j-1.5)*.686,3.685,-1.742,.23,rose)
    }else{
      pines(g,.923)
      g.box([0,1.737,-2.272],[7.12,3.474,.497],navy,.138)
      const t=g.group([0,0,-1.925])
      if(n>=4)dot(t,0,2.785,0,.325,sun)
      for(const s of side){
        if(n>=5){
          dot(t,s*2.005,1.137,0,.425,s<0?blue:rose)
          for(let j=0;j<(s<0?3:7);j++)t.box([s*2.005+(j-(s<0?1:3))*.243,.438,0],[.182,.26,.159],pearl)
        }
        if(n>=6)t.beam([0,2.785,0],[s*2.005,1.137,0],.058,mint,6)
      }
      badges(g,[stone,n>=8?mint:stone],.791,.137)
      g.box([0,.35,.095],[3.323,.699,.681],stone,.077)
    }
  }else if(id===11){
    if(first){
      for(const s of side){
        const x=s*2.184
        windowShop(g.group([x,0,0]),s<0?red:teal,n>=(s<0?1:2))
        if(n>=(s<0?1:2))for(let j=0;j<4;j++)g.box([x-.972+j*.638,1.122,-.295],[.487,.203,.549],j===1&&n>=3?sun:blue,.038)
        if(n>=3)dot(g,x,2.653,-1.423,.254,sun)
      }
      if(n>=7)crowd(g,2,-1.612,.853,3.452)
    }else{
      pines(g,.944)
      for(let i=0;i<5;i++){
        const x=(i-2)*1.667,on=i<(n>=6?5:n>=5?4:n>=4?3:0)
        g.box([x,.094,-.282],[1.517,.188,2.292],stone,.077)
        for(const z of [-1.133,.551])g.box([x,.21,z],[1.457,.052,.273],on?[sun,mint,blue,rose,pearl][i]:navy)
        g.cyl([x,1.004,-2.011],.087,.058,2.008,navy,7)
        dot(g,x,2.197,-2.011,.292,n>=10?sun:stone)
      }
    }
  }else if(id===25){
    if(first){
      front(g,plum,n>=6?3:n>=1?1:0)
      star(g,0,3.632,-.933,.962)
      for(const x of [-3.86,-1.05,1.05,3.86])g.cyl([x,1.477,-.177],.147,.126,2.954,cream,9)
      if(n>=7){
        g.box([0,.348,.212],[4.473,.696,.819],navy,.065)
        const c=n>=9?mint:sun
        badges(g,[c,n===8?rose:c,c],.992,.304)
      }
    }else{
      racks(g,0,navy)
      for(let i=-1;i<=1;i++){
        const x=i*2.634
        for(let j=0;j<4;j++)g.box([x,.315+j*.659,-.539],[2.165,.134,.55],cream)
        for(let j=0;j<3;j++){
          if(n<4&&i!==1)continue
          for(let k=0;k<4;k++){
            const color=i===1&&n>=5?sun:i===0?wood:shade[(j+k)%5]
            g.cyl([x-.68+k*.452,.627+j*.659,-.454],.18,.18,.468,color,6)
          }
        }
      }
      dot(g,0,3.233,-1.57,.412,n>=3?mint:rose)
    }
  }else if(id===35){
    if(first){
      front(g,teal,n>=10?3:1)
      clock(g,0,3.605,-.938)
      for(const s of side){
        const x=s*2.291,on=n>=(s<0?1:5)
        g.box([x,.73,.291],[1.34,1.461,.839],navy,.059)
        g.box([x,1.077,.726],[1.077,.495,.06],on?mint:stone)
        if(on&&n>=4)g.box([x,.589,.837],[.579,.089,.37],pearl)
      }
    }else{
      racks(g,4,blue)
      for(const s of side){
        g.box([s*2.631,3.132,-1.615],[1.975,.503,1.145],s>0&&n<9?rose:mint,.06)
        if(s<0||n<6)crate(g,s*.635,0,.255,s>0?red:gold)
      }
    }
  }else if(id===36){
    if(first){
      windowShop(g.group([-2.45,0,0]),red,n>=2)
      windowShop(g.group([2.45,0,0]),plum,n>=7)
      gate(g,-2.45,n>=5)
      gate(g,2.45,n>=7)
      if(n>=2)for(let i=0;i<6;i++)dot(g,-3.599+.459*i,1.321,-.162,.106,sun)
      if(n>=7)crowd(g,3,-.546,-.195)
    }else{
      g.box([0,1.372,-2.262],[7.719,2.744,1.107],stone,.072)
      g.box([0,1.416,-1.683],[6.903,2.276,.116],n>=3?pearl:navy)
      const p=g.group([-2.569,0,-.59])
      p.box([0,.631,0],[1.379,1.262,1.343],navy,.048)
      if(n>=3)for(const x of [-.456,.456])p.group([x,1.553,0],[PI/2,0,0]).cyl([0,0,0],.44,.44,.397,teal,10)
      if(n>=4&&n<8)for(let i=0;i<3;i++)crate(g,.299+i*1.142,0,-.681,stone)
      badges(g,n>=9?[mint,mint,mint]:[stone,stone,stone],2.922,-1.897)
    }
  }
}

export function dataLife(g:Builder,id:number,site:number,n:number,t?:number){
  if(site!==1&&site!==2)return
  if(t===undefined){buildings(g,id,site,n);return}
  const first=site===1
  const x=3.831*sin(t*.622)
  const crossing=(lane:number,offset:number)=>{
    const u=(t*.206+offset)%1
    person(g.group([lane,.024,2.038-2.161*u],[0,PI,0]),id%10,sin(t*11+offset))
  }
  if(id===1){
    if(first){
      walk(g,t,3,1.321,n>=6?-4.32:-.982,n>=6?4.324:1.021)
      if(n>=6)walk(g,t+.333,2,1.946)
    }else if(n>=9){
      crossing(2.382,0)
      crossing(2.382,.5)
    }else walk(g,t,1,1.781)
  }else if(id===2){
    if(!first){
      if(n>=10){
        for(const s of side)for(const offset of [0,.5]){
          const u=(t*.195+offset)%1
          crate(g,s*2.121,.23,-.187+2.151*u,s<0?teal:gold)
        }
      }else if(n>=4)for(const d of side)dot(g,d*2.121,2.458,-.444,.087+.04*sin(t*2),sun)
      walk(g,t,3,1.419,-4.389,-3.813)
    }else walk(g,t,n>=6?3:2,1.061,-3.132,n>=6?3.114:-1.113)
  }else if(id===3){
    if(first){
      clock(g,0,3.135,-.665,n>=1?t:0)
      if(n>=3)crossing(0,0)
      if(n>=7||n===0)walk(g,t,2,1.873,.935,3.916)
    }else{
      walk(g,t,8,1.538)
      if(n>=10)walk(g,t,9,.684,.345,3.285)
    }
  }else if(id===4){
    if(first){
      for(let j=0;j<3;j++){
        if(n<1||j===2&&n<6||j===1&&n>=4&&n<6)continue
        for(let i=0;i<3;i++)dot(g,(j-1)*2.788,.635,-.209+1.442*((t*.848+i/3)%1),.093,blue)
      }
    }else if(n>=2){
      dot(g,3.523*sin(t*1.188),1.914,-.399,.156,sun)
      if(n>=9)dot(g,2.626,1.14,1.262*((t*.728)%1),.118,mint)
    }
    walk(g,t,0,1.857)
  }else if(id===5){
    if(first&&n>=1){
      crossing(-1.262,0)
      if(n>=7)crossing(1.262,.341)
    }else{
      walk(g,t,7,1.344)
      if(!first&&n>=6){
        const u=(t*.565)%1
        for(const s of side)dot(g,s*2.005*u,2.785-1.648*u,-1.799,.158,pearl)
      }
    }
  }else if(id===11){
    if(first)walk(g,t,5,1.662,-3.24,n>=2?3.259:-1.267)
    else if(n>=10){
      for(const d of side){
        const u=(t*.131+d*.209+1)%2
        person(g.group([-3.845+7.69*(u<1?u:2-u),.192,-.322+.323*d],[0,u<1?PI/2:-PI/2,0]),d+3,sin(t*10))
      }
    }else walk(g,t,1,1.751)
  }else if(id===25){
    if(first){
      walk(g,t,6,1.74)
      if(n>=6)star(g,2.747,3.644+.185*sin(t*2),-.797,.391)
    }else{
      cart(g,x,n>=5?gold:stone)
      walk(g,t,5,.376)
    }
  }else if(id===35){
    if(first){
      clock(g,0,3.605,-.938,t)
      if(n>=10){
        crossing(-.347,0)
        crossing(.347,.38)
      }else walk(g,t,6,1.604)
    }else{
      walk(g,t,8,1.691)
      dot(g,x,2.207,-.381,.186,n>=9?mint:rose)
    }
  }else if(id===36){
    if(first&&n>=5){
      crossing(-2.45,.537)
      if(n>=7)crossing(2.45,0)
    }else{
      if(!first&&n>=8)cart(g,x,blue)
      walk(g,t,8,first?1.855:.479)
    }
  }
}
