import type {Builder} from '../CityMesh'
import {person} from '../CityBusModels'
import type {Itinerary} from './Routes'

export const artsRoutes:Record<number,Itinerary>={
  7:{names:['Кинотеатр в парке','Двор монтажников','Крытый кинозал'],stops:'0110102120',traffic:'van',changes:[
    'Над экраном загорается первая лампа','Во дворе появились пять ящиков с оборудованием','За инвентарём пришли две бригады','По краям зала зажглись огни прохода','Подъёмник подаёт оборудование на ферму',
    'Все три ряда получили красные кресла','Зал включил освещение над кассой','Под балкой подвесили две колонки','Зрители идут под крышу запасного зала','Зрители заняли все 60 мест. Фильм идёт!']},
  8:{names:['Планетарий','Центр собеседований','Кружок астрономии'],stops:'1101221200',traffic:'taxi',changes:[
    'У входа появились три карточки задач','На карточках зажглись отметки проверки','Двери планетария светятся, у стола первый гость','На стойке появились три листа с вопросами','Над макетом Земли движется Луна',
    'У доски видны часы до конца урока','За столом теперь два собеседника','У планетария собралась детская группа','Загорелась девятая звезда на стенде','Вся карта звёзд сияет над группой']},
  16:{names:['Канатная дорога','Киоски у подножия','Пересадочный узел'],stops:'1200202010',traffic:'tram',changes:[
    'На пяти терминалах отмечены места ошибок','Три экрана связаны общей дорожкой','В билете видны время, станция и свободные места','На макете можно выбрать два билета','Толпа уходит к соседней платформе',
    'На билете сохраняются два места и сумма','На входе появились галочка и крест','Ширина заголовка настроена для малого экрана','У киосков появились крупные кнопки «+»','Кабины уходят к вершине быстрее']},
  17:{names:['Библиотека','Бюро бронирования','Двор обсерватории'],stops:'1101102022',traffic:'bike',changes:[
    'На календаре красным отмечено совпадение','Часы показывают задержку между записями','Зажглись лампы на книжных полках','На стенде видны две строки расписания','Вместо двух красных записей осталась одна бронь',
    'У телескопа зажглась подсветка объектива','У стойки выдачи сменяется статус прибора','За телескопом пришёл второй читатель','Кружкам выделены два разных окна времени','Наблюдатели по очереди подходят к телескопу']},
  18:{names:['Лунный мост','Печатный двор','Трамвайная остановка'],stops:'0001122102',traffic:'tram',changes:[
    'На табло появился силуэт рыбы','Ещё один фонарь окрасился в цвет парада','На табло виден уменьшенный знак','На стене типографии появилась афиша','На плакат нанесена сетка из четырёх колонок',
    'На остановке вывесили оба баннера','На обеих афишах крупно светится число 21','Рядом с плакатом появился вертикальный макет','Указатель ведёт вправо к мосту','Зрители идут вдоль светящихся указателей']},
  23:{names:['Вокзальные ячейки','Служба поддержки','Постамат у музея'],stops:'1010211222',traffic:'van',changes:[
    'У окошка появился сотрудник поддержки','Клиент подошёл к терминалу вокзала','На экране три строки обращения','Фургон проверяет маршрут вдоль ячеек','К шкафу у музея подошёл курьер',
    'Часы показывают срок ответа','На часах назначено новое время связи','В открытой ячейке у музея видна посылка','Курьер несёт коробку от ячеек у музея','Получатель уходит с коробкой']},
  24:{names:['Радиомаяк','Городская редакция','Северный причал'],stops:'0011221102',traffic:'bike',changes:[
    'На пульте включён первый канал','Лампа маяка стала золотой','Из печатного станка выходит приглашение','В витрине видны три заголовка','У причала появились дети',
    'К группе присоединились студенты','Три остановки отмечены на карте редакции','Короткое сообщение появилось на экране','На пульте активны девять каналов','Группа отправляется вдоль причала']},
  26:{names:['Мастерская печати','Студенческая площадь','Бюро записи'],stops:'0110112220',traffic:'robot',changes:[
    'Принтер уложил новый слой брелока','У афиши собрались студенты','На афише появился яркий брелок','На брелоке появилась золотая звезда','Установлен второй вариант афиши',
    'На двух стендах загорелись 4 и 6 отметок','На графике виден самый большой спад','На стойке видны три жетона за запись','Группы заполнены, двое ожидают у входа','Брелок напечатан, светятся обе витрины']},
  30:{names:['Музей «Полюс»','Архив фестиваля','Студия «Луч»'],stops:'1021101120',traffic:'van',changes:[
    'На столе лежат две папки участников','Сияние на фасаде стало выше','Студия подготовила проектор','В архиве подсвечены две разные даты','Три документа получили одну дату',
    'Проекторы у музея светятся зелёным','В архиве отмечены пять жетонов разницы','Включён указатель запасной даты','На пробном экране виден короткий показ','Сияние разворачивается на всём фасаде']}
}

const {PI,sin,cos,min}=Math
const dark='#163556',steel='#66869d',cream='#fff0cc',wood='#c8783c',clay='#dc6052',teal='#188d9e',purple='#7973ca'
const sun='!#ffd370',aqua='!#45e9c5',pink='!#ff655d',ice='!#d5faff',blue='!#5482ce'
const palette=[clay,purple,teal,'#ffb355','#4180bf']

function visitor(g:Builder,x:number,z:number,id:number,yaw=0,walk=0,size=1){
  const c=g.group([x,.02,z],[0,yaw,0],size)
  person(c,id,walk)
  return c
}
// Slow down before changing direction at each end of the pavement.
function patrol(g:Builder,t:number,id:number,center:number,width:number,z:number,size=1){
  const a=t*1.35/width+id
  return visitor(g,center+width*sin(a),z,id,PI/2*Math.tanh(cos(a)*6),sin(t*10)*min(1,Math.abs(cos(a))*3),size)
}
function disc(g:Builder,x:number,y:number,z:number,r:number,c:string){
  g.group([x,y,z],[PI/2,0,0]).cyl([0,0,0],r,r,.069,c,14)
}
function tree(g:Builder,x:number,z:number,h=1){
  const p=g.group([x,0,z],[0,0,0],h)
  p.cyl([0,.22,0],.4,.51,.44,wood)
  p.cyl([0,.75,0],.12,.09,.89,wood,6)
  p.ball([0,1.53,0],[.65,.83,.63],'#339e77',9)
  p.ball([.19,1.86,.13],[.44,.55,.44],'#72ca87',7)
}
function paper(g:Builder,x:number,y:number,z:number,c:string){
  g.box([x,y,z],[.76,1.03,.06],cream)
  for(let i=0;i<4;i++)g.box([x,y+.32-i*.19,z+.039],[i===3?.28:.56,.077,.022],i?dark:c)
}
function bench(g:Builder,x:number,z:number){
  for(const s of [-1,1])g.box([x+s*.74,.169,z],[.124,.336,.49],dark)
  g.box([x,.32,z],[2,.095,.54],wood)
  g.box([x,.59,z-.24],[2,.38,.085],wood)
}
function building(g:Builder,wall:string,trim:string,lit:boolean){
  g.box([0,1.38,-1.7],[7.91,2.76,2.38],wall,.073)
  g.box([0,2.8,-1.62],[8.18,.22,2.61],cream,.07)
  g.box([0,2.966,-1.56],[7.72,.167,2.29],wall)
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      const x=s*(1.38+i*.91)
      g.box([x,1.23,-.472],[.844,1.57,.14],dark)
      g.box([x,1.23,-.382],[.69,1.39,.052],lit?sun:steel)
      g.box([x,1.35,-.337],[.73,.078,.045],cream)
    }
    g.box([s*.397,1.018,-.429],[.78,2.03,.205],dark)
    g.box([s*.391,1.262,-.311],[.62,1.33,.047],lit?blue:steel)
    g.box([s*.117,.918,-.246],[.037,.31,.053],trim)
  }
  g.box([0,2.33,-.184],[7.49,.14,1.02],trim,.047)
  for(let j=0;j<12;j++)g.box([(j-5.5)*.604,2.192,.263],[.598,.234,.18],j%2?trim:cream)
}
function clock(g:Builder,x:number,y:number,z:number,hour:number,minute:number){
  disc(g,x,y,z,.72,dark)
  disc(g,x,y,z+.055,.65,ice)
  const c=g.group([x,y,z+.127])
  for(let j=0;j<12;j++)c.group([0,0,0],[0,0,j*PI/6]).box([0,.542,0],[.04,.101,.027],steel)
  c.group([0,0,0],[0,0,-(hour+minute/60)*PI/6]).box([0,.175,.038],[.085,.379,.042],dark)
  c.group([0,0,0],[0,0,-minute*PI/30]).box([0,.234,.082],[.052,.512,.04],clay)
}
function counter(g:Builder,c:string){
  g.box([0,.372,.58],[4.36,.743,.87],c,.068)
  g.box([0,.775,.58],[4.57,.109,1.01],cream,.044)
  g.box([0,.53,1.022],[3.95,.067,.045],sun)
}
function packageBox(g:Builder,x:number,y:number,z:number){
  g.box([x,y,z],[.52,.47,.47],'#eda045',.029)
  g.box([x,y,z],[.106,.478,.479],cream)
  g.box([x+.119,y+.036,z+.24],[.084,.109,.016],dark)
}
function glyph(g:Builder,x:number,y:number,z:number,digit:number,c:string){
  for(const i of ['012456','25','02346','02356','1235','01356','013456','025','0123456','012356'][digit]){
    const j=Number(i),hor=j%3===0
    g.box([x+(hor?0:j%3===1?-.204:.204),y+(3-j)*.155+(hor?0:j%3===1?-.078:.078),z],
      [hor?.4:.083,hor?.092:.415,.045],c)
  }
}
function checklist(g:Builder,x:number,n:number){
  const b=g.group([x,.002,-.041],[-.086,0,0])
  b.box([0,1.23,0],[2.18,2.46,.159],dark,.075)
  for(let i=0;i<3;i++){
    b.box([-.677,1.92-i*.664,.099],[.354,.35,.06],i<n?aqua:steel)
    b.box([.269,1.92-i*.664,.097],[1.046,.136,.07],i<n?ice:steel)
  }
}

// Workshops and venues keep their furniture when another neighbourhood is active.
function set(g:Builder,id:number,site:number,n:number){
  const first=site===1
  if(id===7){
    if(first){
      for(const x of [-3.9,3.9]){
        for(const z of [-1.97,-1.23])g.box([x,1.93,z],[.19,3.86,.19],steel)
        for(let i=0;i<6;i++)g.beam([x,i*.61+.052,-1.97],[x,i*.61+.652,-1.23],.055,cream,5)
      }
      g.box([0,3.77,-1.6],[8.46,.33,1.24],dark,.06)
      g.box([0,3.77,-.955],[7.81,.1,.049],n>=5?sun:steel)
      if(n>=2)for(let i=0;i<5;i++){
        const c=g.group([-3.37+i*.91,0,.074])
        c.box([0,.374,0],[.81,.74,.79],wood,.037)
        c.box([0,.387,.413],[.63,.19,.054],palette[i])
        c.beam([-.35,.05,.444],[.35,.69,.444],.044,cream,4)
      }
      if(n>=8)for(const x of [-3.15,-2.36]){
        g.box([x,2.973,-1.6],[.707,1.18,.88],dark)
        disc(g,x,2.95,-1.127,.277,sun)
      }
      if(n>=3){visitor(g,-3.69,.99,4);visitor(g,-2.89,1.05,1)}
    }else{
      building(g,clay,n>=7?sun:purple,n>=7)
      for(let j=0;j<2;j++)bench(g,2.75*(j?1:-1),.43)
      if(n>=9){
        g.box([-3.48,1.07,.72],[.108,2.14,.11],steel)
        g.box([-3.48,1.83,.72],[1.77,.68,.14],dark)
        g.box([-3.58,1.83,.803],[.99,.117,.038],sun)
        g.tri([-3.15,1.53,.825],[-2.8,1.83,.825],[-3.15,2.13,.825],sun)
      }
    }
  }else if(id===8){
    if(first){
      building(g,teal,aqua,n>=2)
      counter(g,purple)
      if(n>=1)for(let i=0;i<3;i++){
        const x=-2.56+i*2.56
        paper(g,x,3.49,-.674,purple)
        if(n>=2)disc(g,x+.265,3.15,-.589,.137,aqua)
        if(n>=4)paper(g.group([(i-1)*1.25,.875,.59],[-PI/2,0,0],.68),0,0,0,teal)
      }
      if(n>=3)visitor(g,-.69,-.011,3)
      if(n>=7)visitor(g,.69,-.011,2)
    }else{
      g.box([0,1.82,-2],[6.21,3.64,.42],dark,.14)
      g.box([0,1.79,-1.76],[5.87,3.15,.095],purple)
      for(let i=0;i<18;i++)disc(g,2.52*sin(i*8),1.86+1.23*cos(i*7.12),-1.687,i%3?.031:.06,ice)
      if(n>=6)clock(g,2.14,2.34,-1.58,11,59)
      tree(g,-3.88,-1,1.39)
      tree(g,3.88,-1,1.24)
      for(let i=0;i<4;i++)visitor(g,(i-1.5)*.81,1.59,2+i,PI,0,.84)
      g.cyl([0,.415,-.82],.54,.41,.83,cream)
    }
  }else if(id===16){
    if(first){
      for(let i=0;i<5;i++){
        const p=g.group([(i-2)*1.6,0,-.96])
        p.box([0,1.265,0],[1.34,2.53,1.19],i%2?purple:teal,.1)
        p.box([0,1.58,.645],[1.12,1.45,.14],dark)
        p.box([0,2.05,.734],[.82,.156,.051],n===0?steel:n>=9||i===1?ice:pink)
        p.box([0,.999,.74],[.84,.12,.064],i===1&&n<9&&n>=1?pink:steel)
        if(n>=9)for(let j=0;j<2;j++)p.box([0,1.51,.74],[j?.55:.145,j?.145:.545,.088],aqua)
      }
    }else{
      for(let i=0;i<3;i++){
        const p=g.group([(i-1)*2.77,0,-.72])
        for(const s of [-1,1])p.box([s*1.17,1.42,0],[.14,2.84,.39],steel)
        p.box([0,2.35,0],[2.67,1.37,.51],dark,.083)
        p.box([0,2.35,.27],[2.34,1.11,.064],n<2?steel:i===0?pink:i===1?blue:aqua)
        if(n>=2)for(let j=0;j<4;j++)p.box([0,.016,-.3+.68*j],[.29,.032,.419],i===0?clay:ice)
        if(n>=7){
          if(i===2){
            p.beam([-.5,2.3,.384],[-.17,2.023,.384],.083,dark)
            p.beam([-.17,2.023,.384],[.47,2.691,.384],.083,dark)
          }else if(!i)for(const s of [-1,1])p.beam([-.38,2.35+s*.38,.384],[.38,2.35-s*.38,.384],.083,dark)
        }
      }
      if(n>=5)for(let i=0;i<4;i++)visitor(g,1.47+.757*i,.61,(i+2)%8,PI)
    }
  }else if(id===17){
    if(first){
      building(g,purple,cream,n>=5)
      g.box([-.87,1.28,-.087],[4.28,2.42,.24],dark)
      for(let j=0;j<2;j++)for(let i=0;i<5;i++){
        g.box([-2.47+i*.797,1.78-j*.92,.096],[.717,.73,.11],
          n>=1&&i===2?n>=5?j?steel:aqua:pink:j&&n<4?dark:n>=4?blue:steel)
      }
      if(n>=2){clock(g,1.294,3.45,-.86,10,0);clock(g,3.03,3.45,-.86,12,0)}
      visitor(g,2.393,.34,4)
    }else{
      tree(g,-3.69,-1.1,1.6)
      const dome=g.group([2.57,0,-.7])
      dome.cyl([0,.718,0],1.84,1.79,1.435,cream,18)
      dome.ball([0,1.418,0],[1.8,1.33,1.8],teal,14)
      dome.box([0,.59,1.78],[.95,1.18,.26],dark)
      for(const k of [-1,1])if(n>=9)clock(g,2.57+k*1.095,1.432,.61,k<0?6:7,0)
      for(let i=0;i<3;i++)g.beam([-1,1.1,-.38],[-1+cos(i*2.094)*.85,.047,-.38+.85*sin(i*2.094)],.068,steel)
      const tube=g.group([-1,1.39,-.38],[0,0,1.08])
      tube.cyl([0,0,0],.147,.294,2,cream,10)
      tube.cyl([0,1,0],.32,.32,.153,n>=10?sun:steel,10)
    }
  }else if(id===18){
    if(first){
      building(g,clay,sun,n>=4)
      if(n>=4){
        g.box([-1.46,1.74,-.08],[3,3.48,.21],cream)
        for(let j=0;j<4;j++)g.box([-1.46,2.94-j*.325,.051],[2.448-j*.27,.218,.048],j%2?teal:dark)
        placard(g,-1.46,1,.145,1.24)
        if(n>=5)for(let i=0;i<5;i++)g.box([-2.82+.68*i,1.728,.278],[.023,3.21,.021],purple)
      }
      if(n>=8){
        g.box([1.54,1.69,0],[1.89,3.36,.26],dark,.059)
        placard(g,1.54,1.4,.221,1)
        for(let i=0;i<3;i++)g.box([1.54,2.781-i*.239,.149],[1.31,.1,.03],ice)
      }
    }else{
      g.box([0,1.51,-1.82],[8.13,3.02,.41],steel)
      g.box([0,3.09,-1.32],[8.23,.28,2.13],teal,.092)
      for(const s of [-1,1]){
        bench(g,s*2.12,-.575)
        if(n>=6){
          g.box([s*1.98,1.825,-1.56],[3.77,1.989,.193],dark)
          placard(g,s*1.98-.451,1.92,-1.408,s<0?1.31:.761)
          if(n>=7){glyph(g,s*1.98+.78,1.766,-1.337,2,sun);glyph(g,s*1.98+1.29,1.766,-1.337,1,sun)}
        }
        if(n>=10)for(let j=0;j<5;j++){
          const x=s*(.88+j*.74)
          g.tri([x-.21,.035,1.281],[x+.21,.035,1.58],[x-.21,.035,1.894],aqua)
        }
      }
    }
  }
}
function placard(g:Builder,x:number,y:number,z:number,size:number){
  const face=g.group([x,y,z],[0,0,0],size)
  face.ball([0,0,0],[.578,.355,.057],pink)
  face.tri([.41,0,0],[.87,.37,0],[.87,-.37,0],sun)
  disc(face,-.298,.07,.058,.094,dark)
}

function shops(g:Builder,id:number,site:number,n:number){
  const first=site===1
  if(id===23){
    if(first){
      building(g,teal,cream,n>=1)
      counter(g,teal)
      checklist(g,2.38,n>=3?3:0)
      if(n>=6)clock(g,0,3.54,-.411,4,n>=7?30:20)
      if(n)visitor(g,-.706,-.01,2)
      if(n>=3)visitor(g,1.58,1.65,4,PI)
    }else{
      g.box([1.66,1.445,-1.62],[5.41,2.889,2.44],cream,.059)
      g.tri([-1.27,2.91,-.142],[4.581,2.91,-.142],[1.66,4.245,-.142],purple)
      g.box([1.66,2.852,-1.46],[5.81,.23,2.73],purple)
      for(let j=0;j<5;j++)g.cyl([-.61+j*1.126,1.38,-.166],.176,.176,2.76,cream,8)
      disc(g,1.66,3.413,-.111,.36,n>=8?sun:steel)
      g.box([-2.784,1.293,-1.16],[3.57,2.583,1.23],dark,.1)
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const x=-4+i*.809,y=.347+.622*j
        if(n===8&&j===1&&i===2){
          packageBox(g,x,y,-.378)
          g.box([x-.31,y,-.14],[.054,.517,.746],sun)
        }else g.box([x,y,-.55],[.733,.538,.097],n>=5&&j===1&&i===2?aqua:wood)
      }
    }
  }else if(id===24){
    if(first){
      building(g,wood,pink,n>=3)
      if(n>=4)for(let i=0;i<3;i++){
        const p=g.group([(i-1)*1.69,3.666,-1.163],[0,0,0],1.51)
        paper(p,0,0,0,palette[i])
      }
      g.box([-2.38,.57,.45],[2.09,1.14,1.39],steel,.109)
      g.box([-2.38,.76,1.157],[1.27,.14,.12],dark)
      if(n>=7)for(let i=0;i<3;i++){
        const x=.227+1.184*i,y=1.838-.45*sin(i)
        disc(g,x,y,-.16,.221,sun)
        if(i)g.beam([x-1.184,1.838-.45*sin(i-1),-.17],[x,y,-.17],.064,aqua)
      }
      if(n>=8){g.box([1.42,.661,.165],[3.307,.87,.239],dark);g.box([1.42,.689,.317],[2.61,.12,.064],aqua)}
    }else{
      for(let i=0;i<19;i++)g.box([(i-9)*.496,.047,-1.24],[.481,.093,2.79],wood)
      for(const x of [-4.18,-2.1,2.1,4.18]){
        g.cyl([x,.625,-.266],.127,.127,1.25,steel)
        g.ball([x,1.271,-.266],[.208,.197,.209],n>=10?sun:steel)
      }
      g.box([0,.381,-1.62],[4.1,.664,1.41],teal,.19)
      g.box([0,.756,-1.62],[4.19,.126,1.49],cream)
      g.cyl([0,2.248,-1.58],.061,.042,3.15,cream,7)
      g.tri([-.095,3.68,-1.58],[-1.78,1.14,-1.58],[-.095,1.14,-1.58],ice)
      g.tri([.095,3.57,-1.58],[.095,1.05,-1.58],[1.776,1.05,-1.58],n>=10?sun:clay)
      if(n>=5)for(let i=0;i<3;i++)visitor(g,-3.35+.618*i,.522,i+1,0,0,.732)
      if(n>=6)for(let i=0;i<3;i++)visitor(g,1.351+.712*i,.522,i+3)
    }
  }else if(id===26){
    if(first){
      for(const x of [-1.94,1.94]){
        const sign=g.group([x,0,-1.43],[0,x<0?.125:-.125,0])
        sign.cyl([0,.655,0],.133,.141,1.31,steel)
        sign.box([0,2.31,0],[3.611,2.74,.35],dark,.112)
        if(n>=(x<0?3:5)){
          disc(sign,-.318,2.31,.198,.683,blue)
          disc(sign,-.318,2.31,.251,.467,aqua)
          for(let j=0;j<4;j++)sign.box([.982,2.866-j*.312,.223],[.921,.134,.067],x<0?ice:sun)
          if(n>=6)for(let j=0;j<(x<0?4:6);j++)disc(sign,-1.28+j*.473,1.322,.262,.111,sun)
        }
      }
      for(const s of [-1,1])tree(g,4.353*s,-.729,.93)
      if(n>=2)for(let i=0;i<4;i++)visitor(g,-2.511+.66*i,.419,i+3,PI)
    }else{
      building(g,teal,clay,n>=9)
      g.box([-1.954,1.396,-.135],[3.477,2.663,.382],dark,.091)
      if(n>=7)for(let i=0;i<3;i++){
        const h=[2.19,.981,.544][i]
        g.box([-3.005+i*1.042,.239+h/2,.095],[.722,h,.087],[pink,sun,aqua][i])
      }
      counter(g,teal)
      if(n>=8)for(let i=0;i<3;i++)disc(g,-.522+.519*i,.345,1.092,.182,sun)
      if(n>=9){
        for(let i=0;i<20;i++)disc(g,.523+i%10*.331,1.705-Math.floor(i/10)*.535,-.19,.129,aqua)
        visitor(g,2.728,.64,4)
        visitor(g,3.377,.648,8)
      }
    }
  }else if(id===30){
    if(first){
      building(g,purple,sun,n>=5)
      counter(g,wood)
      if(n>=1)for(const d of [-1,1])g.box([1.222*d,.877,.57],[1.036,.094,.72],d<0?teal:clay)
      if(n>=4)for(let j=0;j<(n>=5?3:2);j++){
        const x=(j-1)*1.92
        g.box([x,3.626,-1.024],[1.633,1.55,.139],dark,.09)
        const wrong=n===4&&j===1
        glyph(g,x-.31,3.628,-.918,wrong?2:1,wrong?pink:ice)
        glyph(g,x+.31,3.628,-.918,wrong?1:2,wrong?pink:ice)
      }
      if(n>=7)for(let j=0;j<5;j++)disc(g,-1.341+j*.675,.334,1.08,.162,sun)
      if(n>=8){
        g.box([3.334,1.369,.252],[1.5,1.62,.295],dark,.06)
        glyph(g,3.029,1.358,.419,1,sun)
        glyph(g,3.67,1.358,.419,3,sun)
      }
    }else{
      g.box([0,1.926,-1.958],[7.87,3.852,.394],dark,.121)
      g.box([0,2.05,-1.752],[7.31,3.132,.083],purple)
      if(n>=3){
        g.cyl([0,.551,.813],.49,.304,1.102,steel)
        g.box([0,1.278,.813],[1.768,.488,.983],dark,.096)
        disc(g,-.455,1.312,1.313,.126,n>=9?aqua:sun)
      }
      if(n>=9)for(let i=0;i<10;i++)g.box([(i-4.5)*.696,.73,-1.653],[.48,.126,.055],i<8?aqua:pink)
      for(const d of [-1,1])tree(g,d*4.204,-.46,.98)
    }
  }
}

function motion(g:Builder,id:number,site:number,n:number,t:number){
  const first=site===1
  const p=.5-.5*cos(1.7*t)
  if(id===7&&first){
    const y=n>=5?.28+p*2.35:.28
    g.cyl([2.62,y/2,-.26],.15,.135,y,steel)
    g.box([2.62,y,-.26],[1.92,.133,1.036],sun)
    if(n>=2)for(const d of [-1,1])packageBox(g,2.62+d*.388,y+.314,-.26)
    patrol(g,t,4,0,3.682,1.89)
  }else if(id===7){
    const f=t%6/6
    if(n>=9){
      visitor(g,0,2-f*2.136,6,PI,sin(t*7))
      const q=(f+.5)%1
      visitor(g,-.442,2-q*2.136,2,PI,sin(t*7+.9))
    }else patrol(g,t,6,0,3.917,1.772)
  }else if(id===8&&!first){
    visitor(g,-1.167,-.49,1,.6+.18*sin(t*1.6))
    if(n>=8)for(let i=0;i<4;i++){
      const u=(t*.16+i*.18)%1
      visitor(g,4.2-5.48*u,1.92-i*.21,3+i,-PI/2,sin(t*11+i),.73)
    }
    if(n>=5){
      const orbit=g.group([0,1.431,-.835],[.385,t*1.03,0])
      orbit.ball([0,0,0],[.419,.419,.419],blue)
      orbit.ball([.978,0,0],[.174,.174,.174],ice)
    }
  }else if(id===16){
    patrol(g,t,2,0,3.919,1.792)
    if(n>=2)visitor(g,first?1.631:n>=5?2.667:-2.735,first?.34:1.381,6,PI+.12*sin(t))
  }else if(id===17&&!first){
    if(n>=7)disc(g,2.512,1.186,1.274,.189,p<.52?sun:aqua)
    if(n>=10){
      for(const i of [0,1]){
        const a=t*.84+PI*i
        visitor(g,-1.261+2.356*cos(a),1.252+.534*sin(a),4+i,Math.atan2(-2.356*sin(a),.534*cos(a)),sin(t*9))
      }
    }else patrol(g,t,1,-1.29,2.52,1.826)
  }else if((id===18||id===24)&&!first&&n>=10){
    for(let i=0;i<2;i++)visitor(g,-4.43+8.86*((t*.162+i*.5)%1),1.631,6+i,PI/2,sin(t*11+i))
  }else if(id===23&&!first){
    if(n>=5){
      const k=(t*.148)%1
      const x=n>=9?-2.481+6.812*k:-2.71
      const courier=visitor(g,x,n>=9?.931:.266,n>=10?1:6,n>=9?PI/2:PI+.2*sin(t*2),n>=9?sin(t*9):0)
      if(n>=9)packageBox(courier,0,.37,.325)
    }else patrol(g,t,6,1,3,1.727)
  }else if(id===24&&first){
    if(n>=3)g.box([-2.38,.722,1.228+.484*p],[1.061,.043,.983*p+.087],ice)
    patrol(g,t,5,1.43,2.111,1.944)
  }else if(id===30&&!first){
    if(n>=9&&t%10<8)for(let i=0;i<28;i++){
      const x=(i-13.5)*.24,y=2.152+.451*sin(x+t*2)
      g.box([x,y,-1.637],[.207,.792+.419*sin(x*2+t),.068],i%4?ice:aqua)
    }
    visitor(g,1.924,.73,5,PI+.242*sin(t))
  }else{
    patrol(g,t,id%9,n>=4?.25:0,n>=4?3.89:2.43,1.842)
  }
}

export function artsLife(g:Builder,id:number,site:number,n:number,t?:number){
  if(site!==1&&site!==2)return
  if(t!==undefined)return motion(g,id,site,n,t)
  if(id<=18)set(g,id,site,n)
  else shops(g,id,site,n)
}
