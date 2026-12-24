import type { Directive } from 'vue'
import { labelCells } from '~/utils/stackTable'

// v-stack-table (junto a class="table-stack"): la tabla se muestra como
// tarjetas en pantallas chicas. `updated` re-etiqueta cuando cambian las filas.
const stackTable: Directive<HTMLTableElement> = {
  mounted: (el) => { labelCells(el) },
  updated: (el) => { labelCells(el) },
}

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive('stack-table', stackTable)
})
