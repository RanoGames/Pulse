// Node 22.18+ or 24, from the repository root: node qa/safe-links.mjs
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {isHttpsLink,isMaterialLink,isProjectLink} from '../frontend/src/safeLink.ts'

test('Некорректные ссылки из форм и старых записей не становятся переходами',()=>{
  for(const url of [
    null,{},['https://example.org'],'','http://example.org/','//example.org/', 'https:///example.org',
    'javascript:void(0)','data:text/plain,abc','https://','https://user@example.org','https://@example.org',
    'https://example.org:0','https://example.org:70000','https://example.org%2fother/work',
    'https://example.org\\path','https://example.org/\npath','https://example.org/\u202epath'
  ]){
    for(const allow of [isHttpsLink,isProjectLink,isMaterialLink])assert.equal(allow(url),false,String(url))
  }
})

test('Внутренней ссылкой может быть только аннотация каталога',()=>{
  const card='/api/v1/catalog/dev-143'
  assert.equal(isMaterialLink(card),true)
  assert.equal(isHttpsLink(card),false)
  for(const other of ['/admin',card+'/../',card+'?q=1',card+'#test'])assert.equal(isMaterialLink(other),false)
  assert.equal(isMaterialLink('https://пример.рф:443/events/?page=1#here'),true)
})

test('Портфолио принимает только прямые ссылки на проекты',()=>{
  for(const domain of ['github.com','gitverse.ru','gitlab.com']){
    const url='https://'+domain+'/team/project'
    assert.equal(isProjectLink(url),true)
    for(const suffix of ['?key=dummy','/../private','#top','?'])assert.equal(isProjectLink(url+suffix),false)
  }
  assert.equal(isProjectLink('https://github.com.example.org/team/project'),false)
})
