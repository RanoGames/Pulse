// Node 22.18+ or 24, from the repository root: node qa/streak.mjs
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {creditDay,localDay,studyCalendar,readStreak,streakFor} from '../frontend/src/streak.ts'

const blank=()=>readStreak(null)
const reload=log=>readStreak(JSON.stringify(log))
const stats=(log,date)=>{
  const {length,earned,freezes}=streakFor(log,date)
  return [length,earned,freezes]
}

test('Открытие и перезагрузка без заданий не запускают серию',()=>{
  const log=blank()
  assert.deepEqual(stats(log,'2026-01-01'),[0,false,5])
  assert.deepEqual(stats(reload(log),'2027-01-01'),[0,false,5])
  assert.deepEqual(readStreak('{'),log)
  assert.deepEqual(readStreak('{"days":["2026-02-29",null,3],"steps":[false]}'),log)
})

test('Шаги разных направлений и игры дают один огонёк за сутки',()=>{
  let log=creditDay(blank(),'2026-12-10','14/lesson')
  log=creditDay(reload(log),'2026-12-10','16/lesson')
  log=creditDay(log,'2026-12-10')
  assert.deepEqual(stats(reload(log),'2026-12-10'),[1,true,5])
  assert.deepEqual(stats(log,'2026-12-11'),[1,false,5])
  log=creditDay(log,'2026-12-11','16/lesson')
  assert.deepEqual(stats(log,'2026-12-11'),[1,false,5],'Возврат старой галочки')
  log=creditDay(log,'2026-12-11')
  log=creditDay(log,'2026-12-12','23/lesson')
  assert.deepEqual(stats(log,'2026-12-12'),[3,true,5])
})

test('Пять холодных дней подряд сохраняют длину серии до конца сегодняшнего дня',()=>{
  const log=creditDay(blank(),'2026-12-26')
  const today='2027-01-01'
  assert.deepEqual(stats(log,today),[1,false,0])
  const {week}=streakFor(reload(log),today)
  assert.deepEqual(week.map(day=>day.state),['earned',...Array(5).fill('frozen'),'today'])
  assert.deepEqual(stats(creditDay(log,today),today),[2,true,0])
  assert.deepEqual(stats(log,'2027-01-02'),[0,false,0])
  assert.deepEqual(stats(creditDay(log,'2027-01-02'),'2027-01-02'),[1,true,0])
})

test('Пять заморозок суммарно, шестой пропуск прерывает серию и не пополняет запас',()=>{
  let log=creditDay(blank(),'2026-05-01')
  log=creditDay(reload(log),'2026-05-04')
  assert.deepEqual(stats(log,'2026-05-04'),[2,true,3])
  log=creditDay(log,'2026-05-08')
  assert.deepEqual(stats(log,'2026-05-08'),[3,true,0])
  assert.deepEqual(stats(log,'2026-05-10'),[0,false,0])
  assert.equal(streakFor(log,'2026-05-10').week.at(-2).state,'missed')
  log=creditDay(log,'2026-05-10')
  assert.deepEqual(stats(log,'2026-05-10'),[1,true,0])
  assert.deepEqual(stats(log,'2028-05-10'),[0,false,0])
})

test('Местная полночь, високосный февраль и переход на летнее время',()=>{
  assert.equal(localDay(new Date(2028,1,29,0,1)),'2028-02-29')
  assert.equal(localDay(new Date(2028,1,29,23,59)),'2028-02-29')
  const leap=creditDay(creditDay(blank(),'2028-02-28'),'2028-03-01')
  assert.deepEqual(stats(leap,'2028-03-01'),[2,true,4])
  const spring=creditDay(creditDay(blank(),'2026-03-28'),'2026-03-30')
  assert.deepEqual(stats(spring,'2026-03-30'),[2,true,4])
  const autumn=creditDay(creditDay(blank(),'2026-10-24'),'2026-10-26')
  assert.deepEqual(stats(autumn,'2026-10-26'),[2,true,4])
})

test('В профиле длина серии и заморозки берутся из подтверждённого итога',()=>{
  const days=['2026-02-01','2026-02-03']
  const confirmed={length:1,freezes:2,earned:true}
  const card=studyCalendar({days,steps:[]},'2026-02-03',confirmed)
  assert.equal(card.length,confirmed.length)
  assert.equal(card.freezes,confirmed.freezes)
  assert.equal(card.earned,confirmed.earned)
  assert.equal(card.week.at(-1).date,'2026-02-03')
  assert.equal(card.lastWeek,2)
  assert.equal(card.lastMonth,2)
})
