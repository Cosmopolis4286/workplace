<template>
  <div class="relative w-full" :style="{ height: fill ? '100%' : height + 'px' }">
    <canvas ref="chartRef"></canvas>
  </div>
</template>

<script setup>
import { ref, onMounted, watch, nextTick } from 'vue'
import { useNuxtApp } from '#app'

const props = defineProps({
  data: {
    type: Object,
    required: true
  },
  options: {
    type: Object,
    default: () => ({})
  },
  height: {
    type: Number,
    default: 300
  },
  // Llena la altura del contenedor padre (que debe tener una definida).
  fill: {
    type: Boolean,
    default: false
  }
})

const chartRef = ref(null)
let chartInstance = null

const defaultOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: {
    intersect: false,
    mode: 'index'
  },
  plugins: {
    legend: {
      position: 'top',
      labels: {
        usePointStyle: true,
        padding: 20
      }
    },
    tooltip: {
      mode: 'index',
      intersect: false,
    }
  },
  scales: {
    x: {
      display: true,
      ticks: {
        maxTicksLimit: 7
      },
      grid: {
        display: false
      }
    },
    y: {
      display: true,
      beginAtZero: true,
      ticks: {
        maxTicksLimit: 6
      },
      grid: {
        color: 'rgba(0, 0, 0, 0.1)'
      }
    }
  },
  elements: {
    line: {
      tension: 0.4
    },
    point: {
      radius: 4,
      hoverRadius: 6
    }
  }
}

onMounted(async () => {
  await nextTick()
  if (chartRef.value) {
    const ctx = chartRef.value.getContext('2d')
    const { $chart } = useNuxtApp()
    const Chart = await $chart()

    chartInstance = new Chart(ctx, {
      type: 'line',
      data: props.data,
      options: { ...defaultOptions, ...props.options }
    })
  }
})

watch(() => props.data, (newData) => {
  if (chartInstance) {
    chartInstance.data = newData
    chartInstance.update()
  }
}, { deep: true })

onUnmounted(() => {
  if (chartInstance) {
    chartInstance.destroy()
  }
})
</script>