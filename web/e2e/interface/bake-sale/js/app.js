const pick = document.getElementById('pick')
const cakes = document.getElementById('cakes')
const order = document.getElementById('order')

pick.addEventListener('click', () => { cakes.hidden = !cakes.hidden })
cakes.addEventListener('click', (event) => {
  if (!event.target.matches('.cake')) return
  order.textContent = event.target.textContent + ' cake is yours.'
  cakes.hidden = true
})
