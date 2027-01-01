<script setup lang="ts">
import { Activity, Play, Square } from '@lucide/vue'
/* oxlint-disable eslint/no-await-in-loop -- Timings require isolated, sequential runs. */
import { ref, watch, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import Hint from '@/components/common/Hint.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectItem,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableCell,
  TableBody,
} from '@/components/ui/table'
import { METHODS, SELECT_OPTIONS } from '@/config/studio'
import { measure } from '@/gif/benchmark'
import { METHOD_KEYS } from '@/i18n/labels'
import type { BenchRow, GifResult } from '@/types/studio'
import { formatSize } from '@/utils/format'

const { t } = useI18n()
const props = defineProps<{ result: GifResult }>()
const workers = defineModel<number>('workers', { required: true })
const rows = ref<BenchRow[]>([])
const isRunning = ref(false)
const status = ref('')
const completed = ref(0)
const step = ref(0)
let controller: AbortController | undefined

function stop() {
  controller?.abort()
  isRunning.value = false
  status.value = 'bench.cancelled'
}

watch([() => props.result, workers], () => {
  stop()
  rows.value = []
  status.value = ''
})
onScopeDispose(stop)

async function run() {
  const task = new AbortController()

  controller = task
  rows.value = []
  isRunning.value = true

  try {
    for (const [i, method] of METHODS.entries()) {
      step.value = i
      completed.value = 0
      status.value = METHOD_KEYS[method]
      const row = await measure(
        method,
        props.result,
        workers.value,
        task.signal,
        count => {
          completed.value = count
        },
      )

      task.signal.throwIfAborted()
      rows.value.push(row)
    }

    status.value = 'bench.complete'
  } catch {
    if (!task.signal.aborted) {
      status.value = 'bench.failed'
    }
  } finally {
    if (controller === task) {
      isRunning.value = false
    }
  }
}
</script>
<template>
  <Dialog>
    <Hint :text="t('mode.benchmark')">
      <DialogTrigger as-child>
        <Button
          size="icon"
          variant="ghost"
          :aria-label="t('mode.benchmark')"
          :class="isRunning && 'text-indigo-500'"
        >
          <Activity />
        </Button>
      </DialogTrigger>
    </Hint>
    <DialogContent
      :close-label="t('code.close')"
      class="grid-cols-1 max-h-[92dvh] overflow-auto sm:max-w-240"
    >
      <div class="flex flex-wrap items-center justify-between gap-3 pr-6">
        <DialogTitle class="flex items-center gap-2"
          ><Activity />{{ t('mode.benchmark') }}</DialogTitle
        >
        <div class="flex items-center gap-3 flex-wrap">
          <Select
            v-model="workers"
            :disabled="isRunning"
          >
            <SelectTrigger
              :aria-label="t('bench.parallel')"
              class="w-fit"
            >
              <SelectValue>{{
                t('bench.workers', { n: workers })
              }}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="count in SELECT_OPTIONS.workers"
                :key="count"
                :value="count"
              >
                {{ t('bench.workers', { n: count }) }}
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            v-if="isRunning"
            variant="outline"
            @click="stop"
          >
            <Square />{{ t('bench.cancel') }}
          </Button>
          <Button
            v-else
            size="lg"
            @click="run"
          >
            <Play />{{ t('bench.run') }}
          </Button>
        </div>
      </div>
      <Progress
        v-if="isRunning"
        :aria-label="t('mode.benchmark')"
        :model-value="
          (100 * (step + completed / result.frames.length)) / METHODS.length
        "
      />
      <p
        role="status"
        v-if="status"
      >
        {{ t(status) }}
        <span v-if="isRunning && completed"
          >{{ completed }} /
          {{ t('video.frames', { n: result.frames.length }) }}</span
        >
      </p>
      <Table class="text-right tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead>{{ t('bench.method') }}</TableHead>
            <TableHead>{{ t('bench.time') }}</TableHead>
            <TableHead>{{ t('bench.rate') }}</TableHead>
            <TableHead>{{ t('opt.output') }}</TableHead>
            <TableHead>{{ t('bench.gap') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="(method, i) in METHODS"
            :key="method"
          >
            <TableCell>{{ t(METHOD_KEYS[method]) }}</TableCell>
            <template v-if="rows[i]">
              <TableCell>{{ rows[i].ms.toFixed(1) }} ms</TableCell>
              <TableCell>{{ rows[i].fps.toFixed(1) }}</TableCell>
              <TableCell>{{ formatSize(rows[i].bytes) }}</TableCell>
              <TableCell>{{ rows[i].maxGap.toFixed(1) }} ms</TableCell>
            </template>
            <template v-else
              ><TableCell
                v-for="n in 4"
                :key="n"
              >
                —
              </TableCell></template
            >
          </TableRow>
        </TableBody>
      </Table>
      <DialogDescription>{{ t('bench.info') }}</DialogDescription>
    </DialogContent>
  </Dialog>
</template>
