import type {Builder} from '../CityMesh'
import {person} from '../CityBusModels'
import type {Itinerary} from './Routes'

export const opsRoutes:Record<number,Itinerary>={
  6:{names:['Цех афиш','Типография театра','Вход в театр'],stops:'1102011222',traffic:'van',changes:[
    'В витрине типографии появилась афиша','На плакате зажглась надпись','На ленту поступил первый ящик',
    'Два окошка получили свои номера залов','Включился конвейер доставки','Брак уехал в отдельный лоток',
    'Пробный тираж отправили на погрузку','У кассы собралась очередь','Открылась вторая дверь','Десять вывесок совпали. Зрители идут на спектакль']},
  12:{names:['Регата','Западная пристань','Диспетчерская гонки'],stops:'1020212210',traffic:'bike',changes:[
    'На мачте прошёл первый сигнал','Отметки лодок получили цвета команд','Обе шкалы идут в такт',
    'На воде появились сигнальные огни','На табло видны два разрыва','Лишняя метка погасла',
    'Загорелся западный сектор','Диспетчер поднял жёлтый флажок','Дежурный катер вышел на воду','У финиша горят оба маяка']},
  13:{names:['Музей билетов','Учебный корпус','Кабинет куратора'],stops:'1100121220',traffic:'taxi',changes:[
    'Появился учебный терминал','К терминалу подошёл наставник','Включилось питание стенда','Над стендом появился образец билета',
    'Разница на втором экране выделена красным','В отчёте скрыты личные поля','Подсвечен первый пункт проверки',
    'Куратор забрал отчёт со стола','Две карточки приняты, третью нужно доработать','Проход открыт. Гости идут в музей']},
  19:{names:['Паромная переправа','Портовая служба','Резервная касса'],stops:'0112112220',traffic:'bus',changes:[
    'Включилось табло у причала','На стене отмечен обычный интервал','Зазвонил колокол','Дежурный подошёл к очереди',
    'На пульте подсвечен значок билета','У пульта появился второй сотрудник','На стойке загорелась стрелка',
    'Очередь разделилась на две','Обе кассы начали пропускать пассажиров','Паром отправился в рейс']},
  20:{names:['Библиотека','Читальный зал','Пункт доставки'],stops:'0110221211',traffic:'robot',changes:[
    'На полках выставили первые книги','Открылась витрина каталога','У стоек появились значки задач','Книгу несут к читателю',
    'Курьер забрал закрытую посылку','На табло видны две группы отправлений','Открыты только нужные ячейки',
    'Временная стойка погасла','На ленте видны возвращённые книги','Открылись двери трёх филиалов']},
  21:{names:['Сцена фестиваля','Вход на фестиваль','Штаб волонтёров'],stops:'1102221120',traffic:'tram',changes:[
    'Зажглись четыре указателя','Ожидающие пошли через вход','На стенде двигаются столбцы посещаемости',
    'У каждой стойки есть ответственный','Красный сигнал поднят первым','Лишние листы убраны со стола',
    'Возле входа горит жёлтая отметка','Развёрнута стойка помощи','В архив передали одну сводку','Зрители заполнили площадку перед сценой']},
  22:{names:['Купол планетария','Центр наблюдения','Зал показа'],stops:'1101212210',traffic:'taxi',changes:[
    'На столе три световых сигнала','Два повтора объединены','На куполе зажглись новые звёзды',
    'Плановая работа отмечена отдельно','Два луча сходятся в одной точке','Загорается знак ожидания','Выделены только нужные экраны',
    'К сеансу подошёл старший смены','Осталось одно жёлтое уведомление','Звёздное шоу на куполе и трёх экранах запущено']}
}
const dark='#1b2b4d',stone='#487094',red='#e25858',coral='!#ff685a',gold='!#ffd466',cream='#ffefc4',cyan='!#66ffeb',green='#25968c',violet='#845bce'
const {sin,cos,PI}=Math
function hall(g:Builder,accent:string,n:number,open:number){
  g.box([0,1.52,-1.7],[8.65,3.04,2.4],accent,.16)
  g.box([0,3.03,-1.58],[9.15,.26,2.72],dark,.1)
  g.box([0,3.12,-.16],[8.86,.06,.12],n>=open?cyan:gold)
  for(const s of [-1,1]){
    g.box([s*4,1.45,-.44],[.26,2.87,.42],cream)
    for(let i=0;i<3;i++){
      const x=s*(1.59+i*.82)
      g.box([x,1.54,-.434],[.67,1.72,.24],dark)
      g.box([x,1.56,-.3],[.568,1.51,.06],n>=open||i===0?gold:stone)
      g.box([x,1.61,-.23],[.68,.084,.091],dark)
    }
    g.box([s*.61,1.12,-.411],[1.16,2.22,.29],n>=open?dark:stone)
    if(n<open)g.box([s*.12,1,-.22],[.07,.42,.1],gold)
  }
}
function counter(g:Builder,x:number,z:number,c:string){
  const k=g.group([x,0,z])
  k.box([0,.36,0],[1.66,.72,.83],c,.065)
  k.box([0,.76,0],[1.79,.09,.91],cream)
  return k
}
function monitor(g:Builder,x:number,y:number,z:number,lit:string){
  const panel=g.group([x,y,z],[-.32,0,0])
  panel.box([0,0,0],[1.13,.77,.13],dark,.05)
  panel.box([0,0,.074],[.95,.59,.041],lit)
}
function walk(g:Builder,t:number,id:number,from:number,to:number,z:number){
  const u=(t*.24+id*.16)%1
  person(g.group([from+(to-from)*u,0,z],[0,Math.sign(to-from)*1.57,0]),id,sin(t*11+id))
}
function doorway(g:Builder,t:number,n:number,x:number){
  for(let i=0;i<n;i++){
    const f=(t*.27+i/n)%1
    person(g.group([x+.19*sin(i*7),0,2.66-f*3.03],[0,PI,0]),i,sin(t*9+i))
  }
}
function lamps(g:Builder,total:number,n:number,y:number,c:string){
  for(let i=0;i<total;i++)g.box([(i-(total-1)/2)*7.4/total,y,-.102],[6.02/total,.27,.12],i<n?c:dark)
}
function desk(g:Builder,id:number,n:number){
  const audit=id===13,soc=id===22,port=id===19
  hall(g,audit?violet:port?green:stone,n,audit?8:port?6:9)
  for(let i=0;i<3;i++){
    const k=counter(g,(i-1)*2.56,1,port?stone:soc?violet:red)
    const col=audit?(n<9?stone:i<2?cyan:gold):soc?(n<1?dark:n===1?coral:i<2?(n<4?gold:cyan):n>=9?gold:dark):
      port?(n>=5&&i===0?coral:n>=2?cyan:dark):n>=4?cyan:stone
    monitor(k,0,1.19,0,col)
    if(audit&&n>=6&&n<8)k.box([0,.85,.27],[.92,.1,.36],cream)
    if(soc&&n>=6&&i===1)k.cyl([0,1.73,0],.09,.07,.29,gold)
    if(!audit&&!soc&&!port&&n>=4)person(k.group([0,0,-.8]),i+1,0)
  }
  if(port){
    g.cyl([0,3.47,-1.2],.54,.21,.6,gold)
    if(n>=6)person(g.group([2.58,0,.24]),6,0)
  }
  if(id===21&&n>=5)g.box([-2.56,1.75,1],[.48,.21,.18],coral)
  lamps(g,7,Math.min(7,n),2.64,audit?cyan:soc?gold:coral)
}

export function opsLife(g:Builder,id:number,site:number,n:number,t?:number){
  const a=site===1
  if(t!==undefined){
    if(id===6){
      if(a){
        const x=n<7?-2.8+.43*sin(t*1.7):((t*1.6)%7)-3.5
        g.box([x,.88,1.53],[.68,.2,.77],cream)
        if(n>=6)g.box([3.92,.3,1.95],[.81,.44,.74],coral)
      }else if(n>=10)doorway(g,t,4,0)
      else if(n>=8)for(let i=0;i<(n===8?6:3);i++)person(g.group([-.28+.29*(i%2),0,.05+i*.46],[0,PI,0]),i,.13*sin(i+t))
      else walk(g,t,2,4,1,1.61)
    }else if(id===12){
      if(a){
        const vessel=g.group([n>=9?3.62*sin(.71*t):-3.45,.32+.04*cos(t*4),1.01])
        vessel.box([0,0,0],[1.73,.41,.81],red,.13)
        vessel.box([.17,.4,0],[.74,.61,.68],cream,.08)
        vessel.box([.17,.47,.35],[.54,.17,.025],dark)
        if(n>0)vessel.box([.11,.8,0],[.18,.16,.18],gold)
      }else for(const s of [-1,1]){
        const x=3.63*sin(t*1.36+(n>=3?0:s))
        g.box([x,1.91+s*.46,-.19],[.11,.39,.09],cyan)
      }
    }else if(id===13){
      if(a&&n>=2)person(g.group([-.68,0,1.13],[0,-1.26+.2*cos(t),0]),5,.06*cos(t))
      else if(!a&&n>=8)walk(g,t,4,3.83,-3.83,2.04)
      else walk(g,t,1,-4,-1.9,2.09)
    }else if(id===19){
      if(a){
        const bell=g.group([0,3.23,-.88],[0,0,n>=3?.72*sin(6*t):0])
        bell.box([0,-.2,0],[.12,.51,.12],dark)
        bell.ball([0,-.47,0],[.125,.125,.125],red,6)
        walk(g,t,5,-4.65,-2.27,2.04)
      }else{
        if(n>=4)person(g.group([-3.52,0,.34],[0,1.45,0]),4,.12*sin(t))
        for(let i=0;i<6;i++){
          const x=n>=8&&i>=3?1.82:-1.82
          const z=n>=9?2.54-((i%3)*.755+t*.87)%2.18:.63+.39*(n>=8?i%3:i)
          person(g.group([x,0,z],[0,PI,0]),i,n>=9?sin(i+10*t):.11*sin(t+i))
        }
      }
    }else if(id===20){
      if(a&&n===10)for(let i=-1;i<=1;i++)doorway(g,t+i,2,2.83*i)
      else if(!a&&n>=5){
        const x=4.37-(t*1.45)%8.74
        walk(g,t*1.45/8.74/.24,0,4.37,-4.37,2.04)
        g.box([x-.31,.43,2.06],[.36,.3,.38],gold)
      }else walk(g,t,3,4.64,-4.64,2.06)
    }else if(id===21&&a){
      if(n>=2)doorway(g,t,3,0)
      else for(let i=0;i<4;i++)person(g.group([0,0,.46+.49*i],[0,PI,0]),i,.12*cos(t+i))
    }else if(id===22&&!a){
      if(n>=5)for(const s of [-1,1])g.beam([s*2.7,.64,1.71],[.31*sin(t),2.5,-1.42],.031,cyan,4)
      if(n>=8)walk(g,t,7,-4.16,4.16,2.29)
      else walk(g,t,3,-4.16,-2.93,2.29)
    }else{
      walk(g,t,8,4.7,-4.7,2.07)
      if(id===21&&n<6)for(let i=0;i<3;i++)g.box([(i-1)*2.56,.86+.05*sin(5*t+i),1.26],[.43,.04,.32],cream)
      if(id===21&&n>=9)g.box([0,.96,1.31],[.67,.24,.22],cyan)
    }
    return
  }
  if(id===6){
    hall(g,a?green:red,n,a?2:9)
    if(a){
      g.box([0,.43,1.53],[8.47,.74,1.04],dark,.09)
      for(let i=0;i<24;i++)g.box([(i-11.5)*.34,.799,1.53],[.28,.055,.9],stone)
      if(n>0)g.box([0,1.62,-.13],[1.68,1.88,.18],paperColor(n))
      if(n>=2)for(let i=0;i<3;i++)g.box([0,1.12+i*.48,.02],[1.22,.13,.06],dark)
    }else{
      lamps(g,10,n>=10?10:n>=4?2:0,2.58,gold)
      for(const s of [-1,1]){
        const k=counter(g,s*2.8,.26,red)
        monitor(k,0,1.21,.04,n<4?dark:s<0?cyan:gold)
        if(n>=4)for(let j=0;j<(s<0?1:2);j++)k.box([j*.2-.08,1.22,.16],[.09,.27,.05],dark)
      }
    }
  }else if(id===12){
    if(a){
      g.box([0,.07,0],[9.77,.14,4.55],'#1576a4')
      for(let i=0;i<5;i++){
        const x=(i-2)*1.88
        g.cyl([x,1.19,-1.21],.12,.095,2.38,cream)
        g.tri([x,2.4,-1.2],[x+.75,2.05,-1.2],[x,1.7,-1.2],i===0&&n>=1?cyan:gold)
        if(i!==3||n<6)g.box([x,.19,.04],[.7,.05,.18],n>=4?gold:stone)
      }
    }else{
      g.box([0,1.75,-1.28],[9,3.5,2],dark,.16)
      for(const s of [-1,1])for(let i=0;i<18;i++)g.box([(i-8.5)*.45,1.91+s*.46,-.25],[.38,.29,.05],
        n>=5&&(i===6||i===13)?coral:n>=7&&i<5?gold:stone)
      if(n>=8)g.tri([0,3.99,-1],[.78,3.72,-1],[0,3.47,-1],gold)
      counter(g,-2,.67,green);counter(g,2,.67,green)
    }
  }else if(id===13&&a){
    hall(g,stone,n,2)
    if(n>=1)for(let i=0;i<(n>=5?2:1);i++){
      const k=counter(g,i?2.33:-2.33,1.13,violet)
      monitor(k,0,1.25,0,i?coral:cyan)
    }
    if(n>=7)lamps(g,4,1,2.69,coral)
  }else if(id===19&&!a){
    hall(g,green,n,9)
    for(const s of [-1,1]){
      const k=counter(g,s*1.82,.12,stone)
      monitor(k,0,1.18,.06,n>=9||s===1&&n>=7?cyan:coral)
    }
    if(n>=7)g.tri([.13,2.71,0],[.13,2.21,0],[.63,2.46,0],gold)
  }else if(id===20){
    hall(g,a?green:violet,n,10)
    if(a){
      for(let i=-1;i<=1;i++){
        const x=i*2.83
        g.box([x,1.16,-.22],[1.86,2.32,.19],n===10?dark:n>=2?cyan:stone)
        if(n>=3)g.box([x,2.54,-.14],[.9,.26,.12],i===1&&n>=7?dark:gold)
      }
      if(n>=9)for(let i=0;i<4;i++)g.box([-3.71+i*.72,.14,1.26],[.59,.23,.81],i%2?red:stone)
    }else{
      for(const s of [-1,1]){
        const k=counter(g,s*2.5,.81,green)
        monitor(k,0,1.21,.04,s===1&&n>=8?dark:cyan)
        if(n>=6)for(let i=0;i<(s<0?2:3);i++)k.box([(i-1)*.31,1.21,.16],[.16,.22,.06],dark)
      }
    }
  }else if(id===21&&a){
    hall(g,violet,n,2)
    lamps(g,4,n?4:0,2.6,n>=7?gold:cyan)
    if(n>=8)counter(g,3.16,1.25,green)
  }else if(id===22&&!a){
    g.box([0,1.89,-1.75],[8.62,3.78,1.04],dark,.14)
    for(let i=-1;i<=1;i++){
      g.box([i*2.72,1.99,-1.19],[2.43,2.17,.12],n>=7&&i!==1?cyan:stone)
      for(let j=0;j<5;j++)g.box([i*2.72+.75*cos(j*2.4),2+.78*sin(j*2.4),-1.11],[.11,.11,.07],gold)
    }
    for(const s of [-1,1])g.cyl([s*2.7,.33,1.71],.38,.34,.66,violet)
  }else desk(g,id,n)
}
function paperColor(n:number){return n>1?gold:cream}
