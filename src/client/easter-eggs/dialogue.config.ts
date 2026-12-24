/**
 * 小熊独立文案配置文件：支持随时增删改，自带防短时间重复挑选逻辑。
 */
export interface BearDialogueBank {
  readonly general: readonly string[]
  readonly timeOfDay: {
    readonly morning: readonly string[]
    readonly noon: readonly string[]
    readonly afternoon: readonly string[]
    readonly evening: readonly string[]
    readonly lateNight: readonly string[]
  }
  readonly taskState: {
    readonly generating: readonly string[]
    readonly failed: readonly string[]
    readonly highDaily: readonly string[]
  }
  readonly catCaughtSleeping: readonly string[]
}

export const BEAR_DIALOGUES: BearDialogueBank = {
  general: [
    '老板，今天又准备上几个新品？',
    '别催啦，我在给AI递咖啡。',
    '这张图卖出去，记得给我买蜂蜜。',
    '工作室里最忙的其实是我。',
    '偷偷告诉你，隔壁的猫又在摸鱼。',
    '今天的灵感余额看起来很充足。',
    '你负责赚钱，我负责可爱。',
    '我检查过了，今天适合出爆款。',
    '终于有人发现我了！',
    '嘘，这里是我的秘密基地。',
  ],
  timeOfDay: {
    morning: ['早啊老板，今天也要努力营业！'],
    noon: ['先去吃饭吧，灵感也需要补充能量。'],
    afternoon: ['下午茶时间到了，我的蜂蜜呢？'],
    evening: ['今天辛苦啦，再做最后一张？'],
    lateNight: [
      '你怎么还没睡？我都换好睡衣了。',
      '明天再赚也来得及，早点休息吧。',
    ],
  },
  taskState: {
    generating: ['别着急，让AI再想一想。'],
    failed: ['没关系，咱们换个思路再试一次。'],
    highDaily: ['老板，今天这是要把整个店铺都上新吗？'],
  },
  catCaughtSleeping: [
    '又被我抓到上班睡觉了！',
    '上班第一天就开始摸鱼？',
    '你的KPI完成了吗？',
    '老板都在干活，你倒睡上了。',
    '这个月的小鱼干没收！',
  ],
}

export interface BearContextSnapshot {
  isGenerating: boolean
  recentlyFailed: boolean
  todayGenerations: number
  highDailyThreshold: number
  now?: Date
}

function getTimeBucket(date: Date): keyof BearDialogueBank['timeOfDay'] {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 14) return 'noon'
  if (hour >= 14 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'lateNight'
}

export function pickNonRepeating(pool: readonly string[], recent: string[]): string {
  if (!pool.length) return ''
  const fresh = pool.filter(line => !recent.includes(line))
  const candidates = fresh.length ? fresh : pool
  const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0]
  recent.push(picked)
  if (recent.length > 6) recent.shift()
  return picked
}

export function pickBearDialogue(context: BearContextSnapshot, recent: string[], forceGeneral = false): string {
  if (!forceGeneral) {
    // 优先响应真实工作状态，保持温暖幽默的在场感
    if (context.recentlyFailed && !recent.includes(BEAR_DIALOGUES.taskState.failed[0])) {
      return pickNonRepeating(BEAR_DIALOGUES.taskState.failed, recent)
    }
    if (context.isGenerating && Math.random() < 0.45 && !recent.includes(BEAR_DIALOGUES.taskState.generating[0])) {
      return pickNonRepeating(BEAR_DIALOGUES.taskState.generating, recent)
    }
    if (context.todayGenerations >= context.highDailyThreshold && Math.random() < 0.45) {
      const picked = pickNonRepeating(BEAR_DIALOGUES.taskState.highDaily, recent)
      if (picked) return picked
    }
    if (Math.random() < 0.35) {
      const bucket = getTimeBucket(context.now ?? new Date())
      const timeLines = BEAR_DIALOGUES.timeOfDay[bucket]
      if (timeLines.some(line => !recent.includes(line))) {
        return pickNonRepeating(timeLines, recent)
      }
    }
  }
  return pickNonRepeating(BEAR_DIALOGUES.general, recent)
}

export function pickCatCaughtDialogue(recent: string[]): string {
  return pickNonRepeating(BEAR_DIALOGUES.catCaughtSleeping, recent)
}
