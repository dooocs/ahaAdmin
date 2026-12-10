export interface QaPromptConfig {
  name: string
  template: string
  model: string
  model_base_url: string
  temperature: number
  max_retries: number
}

export const DEFAULT_QA_PROMPT_TEMPLATE = `请作为资深内容编辑，对以下 AI 处理后的内容进行质检。
原始内容标题: {original_title}
处理后标题: {processed_title}
摘要: {summary}
Aha Index: {aha_index}

请返回 JSON 格式：
{
  "titleScore": 1-5,
  "summaryScore": 1-5,
  "ahaReasonable": "偏高" | "合理" | "偏低",
  "push": true/false,
  "reason": "一句话理由"
}`

export const DEFAULT_MODEL = 'deepseek-flash'
export const DEFAULT_BASE_URL = 'https://api.deepseek.com'
const DEFAULT_TEMPERATURE = 0.3
const QA_SYSTEM_PROMPT = '你是一个资深内容编辑，请按要求进行质检并只返回 JSON 格式结果。'

const TEMP_ALLOWED_RE = /only\s+([\d.]+)\s+is\s+allowed/i
const modelTempOverride = new Map<string, number>()

export function selectQaPromptTemplate(rows: any[]): QaPromptConfig {
  const enabledRows = (rows || []).filter((r) => r && r.enabled !== false && typeof r.template === 'string' && r.template.trim())
  const hasQaName = (r: any) => typeof r.name === 'string' && r.name.includes('质检')

  const matched =
    enabledRows.find((r) => r.stage === 'qa' && hasQaName(r)) ||
    enabledRows.find((r) => r.stage === 'qa') ||
    enabledRows.find((r) => hasQaName(r))

  if (!matched) {
    return {
      name: 'default_qa',
      template: DEFAULT_QA_PROMPT_TEMPLATE,
      model: DEFAULT_MODEL,
      model_base_url: DEFAULT_BASE_URL,
      temperature: DEFAULT_TEMPERATURE,
      max_retries: 2,
    }
  }

  return {
    name: matched.name || 'qa',
    template: matched.template,
    model: matched.model || DEFAULT_MODEL,
    model_base_url: matched.model_base_url || DEFAULT_BASE_URL,
    temperature: typeof matched.temperature === 'number' ? matched.temperature : DEFAULT_TEMPERATURE,
    max_retries: typeof matched.max_retries === 'number' && matched.max_retries > 0 ? matched.max_retries : 2,
  }
}

export async function loadQaPromptConfig(supabase: any): Promise<QaPromptConfig> {
  const { data, error } = await supabase
    .from('prompt_templates')
    .select('*')
    .eq('enabled', true)
    .order('updated_at', { ascending: false })

  if (error) {
    console.warn('Failed to load prompt_templates for QA, using fallback:', error)
    return selectQaPromptTemplate([])
  }
  return selectQaPromptTemplate(data || [])
}

export function renderQaPrompt(template: string, variables: Record<string, string | number | null | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (match, key) => {
    const val = variables[key]
    return val !== undefined && val !== null ? String(val) : match
  })
}

function resolveTemperature(model: string, temperature: number): number {
  const override = modelTempOverride.get(model)
  return override !== undefined ? override : temperature
}

function handleInvalidTemperature(model: string, currentTemp: number, errText: string): number | null {
  if (!errText.toLowerCase().includes('invalid temperature')) return null

  const existing = modelTempOverride.get(model)
  if (existing !== undefined && existing !== currentTemp) return existing

  const m = TEMP_ALLOWED_RE.exec(errText)
  if (m) {
    const allowed = Number.parseFloat(m[1])
    if (Number.isFinite(allowed) && allowed !== currentTemp) {
      modelTempOverride.set(model, allowed)
      return allowed
    }
  }

  if (currentTemp !== 1.0) {
    modelTempOverride.set(model, 1.0)
    return 1.0
  }

  return null
}

export function deepSeekProvider(model = DEFAULT_MODEL, baseUrl = DEFAULT_BASE_URL) {
  const name = model.trim() || DEFAULT_MODEL
  const base = (baseUrl.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '')
  if (!name.startsWith('deepseek-')) throw new Error('请选择 DeepSeek 模型')
  if (base !== DEFAULT_BASE_URL && base !== `${DEFAULT_BASE_URL}/v1`) {
    throw new Error('请使用 DeepSeek 官方 API 地址')
  }
  return { model: name, model_base_url: base }
}

export async function callQaLlm(
  promptText: string,
  apiKey: string,
  config: QaPromptConfig,
): Promise<{ parsed: any; raw: string }> {
  if (!apiKey.trim()) throw new Error('请先在设置中填写 DeepSeek API Key')

  const { model, model_base_url: baseUrl } = deepSeekProvider(config.model, config.model_base_url)
  const endpoint = `${baseUrl}/chat/completions`
  let temperature = resolveTemperature(model, config.temperature)
  let tempFallbacksLeft = 2

  while (true) {
    const payload: Record<string, any> = {
      model,
      temperature,
      messages: [
        { role: 'system', content: QA_SYSTEM_PROMPT },
        { role: 'user', content: promptText },
      ],
      response_format: { type: 'json_object' },
      thinking: { type: 'disabled' },
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify(payload),
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      const fallbackTemp = handleInvalidTemperature(model, temperature, errText)
      if (fallbackTemp !== null && tempFallbacksLeft > 0) {
        temperature = fallbackTemp
        tempFallbacksLeft--
        continue
      }
      throw new Error(`DeepSeek API Error: ${res.status}${errText ? ` - ${errText.slice(0, 200)}` : ''}`)
    }

    const data = await res.json()
    const raw = data?.choices?.[0]?.message?.content || ''
    if (!raw.trim()) {
      throw new Error('LLM 返回空内容（疑似内容过滤或 thinking 未关闭）')
    }
    return { parsed: JSON.parse(raw), raw }
  }
}
