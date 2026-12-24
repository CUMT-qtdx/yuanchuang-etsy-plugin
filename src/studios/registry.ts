/**
 * 统一工作台模块化注册表。
 * 每个工作台独立维护自己的模块版本、规则版本与侧栏元信息，
 * 同时共用插件底座的模型渠道、元数据清理与更新器，便于后续按工作台独立热更规则包。
 */
export type WorkroomId = 'felt' | 'hoop' | 'reorder' | 'charm' | 'leather'
export type AuxiliaryWorkroomId = 'hoop' | 'reorder' | 'charm' | 'leather'

export interface StudioModuleMeta {
  id: WorkroomId
  label: string
  /** 当前工作台独立模块版本（与插件外壳版本解耦）。 */
  moduleVersion: string
  /** 当前工作台内置提示词 / 规则包版本。 */
  ruleVersion: string
  shelfTitle: string
  shelfAriaLabel: string
  newLabel: string
  downloadPrefix: string
  emptyHint: string
}

export const STUDIO_MODULES: readonly StudioModuleMeta[] = [
  {
    id: 'felt',
    label: '羊毛毡',
    moduleVersion: '2.3.0',
    ruleVersion: 'needle_felt_v2_0',
    shelfTitle: '创作档案',
    shelfAriaLabel: '羊毛毡创作档案',
    newLabel: '新创作',
    downloadPrefix: '羊毛毡作品',
    emptyHint: '上传参考图即可探索设计与文案。',
  },
  {
    id: 'hoop',
    label: '绣绷',
    moduleVersion: '2.2.0',
    ruleVersion: 'hoop_rules_v2',
    shelfTitle: '我的绣绷',
    shelfAriaLabel: '绣绷档案',
    newLabel: '新创作',
    downloadPrefix: '绣绷作品',
    emptyHint: '生成的绣绷会保存在这里，点击记录可继续使用原来的选材。',
  },
  {
    id: 'reorder',
    label: '贴纸排版',
    moduleVersion: '3.1.0',
    ruleVersion: 'reorder_batch_v3',
    shelfTitle: '贴纸排版记录',
    shelfAriaLabel: '贴纸排版档案',
    newLabel: '新创作',
    downloadPrefix: '贴纸排版',
    emptyHint: 'AI 重排记录会保存在这里。本机无损打乱结果可直接一键下载。',
  },
  {
    id: 'charm',
    label: '挂饰',
    moduleVersion: '1.1.0',
    ruleVersion: 'charm_rules_v1',
    shelfTitle: '我的挂饰',
    shelfAriaLabel: '挂饰档案',
    newLabel: '新创作',
    downloadPrefix: '挂饰主图',
    emptyHint: '生成的挂饰主图会保存在这里，点击记录可复用原图与场景。',
  },
  {
    id: 'leather',
    label: '皮革雕刻',
    moduleVersion: '1.0.0',
    ruleVersion: 'leather_rules_v1',
    shelfTitle: '我的皮革雕刻',
    shelfAriaLabel: '皮革雕刻档案',
    newLabel: '新创作',
    downloadPrefix: '皮革雕刻',
    emptyHint: '生成的皮革雕刻图会保存在这里，点击记录可继续使用原来的素胚与图案。',
  },
] as const

export const AUXILIARY_WORKROOMS: readonly AuxiliaryWorkroomId[] = ['hoop', 'reorder', 'charm', 'leather'] as const

export function isWorkroomId(value: unknown): value is WorkroomId {
  return value === 'felt' || value === 'hoop' || value === 'reorder' || value === 'charm' || value === 'leather'
}

export function isAuxiliaryWorkroom(value: unknown): value is AuxiliaryWorkroomId {
  return value === 'hoop' || value === 'reorder' || value === 'charm' || value === 'leather'
}

export function studioModuleMeta(id: WorkroomId): StudioModuleMeta {
  return STUDIO_MODULES.find(item => item.id === id) ?? STUDIO_MODULES[0]!
}
