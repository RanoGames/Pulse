export const brands=[
  {id:'orbit',name:'Орбита',summary:'Планета с линией пульса и кольцом'},
  {id:'signal',name:'Сигнал',summary:'Линия пульса между двумя спутниками'},
  {id:'terra',name:'Рельеф',summary:'Зелёные материки и путеводная звезда'},
  {id:'nova',name:'Полюс',summary:'Буква «П» с восходящей орбитой'}
]
const params=new URLSearchParams(location.search)
// Only the design viewer can opt into a trial mark. Keep the current logo elsewhere.
export const previewBrand=params.has('design')&&location.hostname==='127.0.0.1'?
  brands.find(b=>b.id===params.get('logo'))?.id:undefined
