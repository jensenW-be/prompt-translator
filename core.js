(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PromptTranslatorCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const DEFAULT_SETTINGS = {
    enabled: true,
    language: 'zh',
    detailLevel: 'standard',
    requestType: 'auto'
  };

  const VALID_LANGUAGES = new Set(['zh', 'en', 'bilingual']);
  const VALID_DETAILS = new Set(['brief', 'standard', 'detailed']);
  const VALID_TYPES = new Set(['coding', 'writing', 'image', 'data', 'translation', 'general']);

  const TYPE_LABELS = {
    coding: { zh: '编程', en: 'Coding' },
    writing: { zh: '写作', en: 'Writing' },
    image: { zh: '图像生成', en: 'Image Generation' },
    data: { zh: '数据分析', en: 'Data Analysis' },
    translation: { zh: '翻译', en: 'Translation' },
    general: { zh: '通用', en: 'General' }
  };

  const KEYWORD_RULES = {
    coding: [
      { re: /\b(python|javascript|typescript|golang|rust|java|c\+\+|csharp|c#|php|ruby|swift|kotlin|sql|html|css|react|vue|nextjs|next\.js|node\.?js|docker|kubernetes|bash|shell|regex|graphql|rest api)\b/i, w: 3 },
      { re: /\b(chrome extension|unit test|pytest|jest|stack trace|traceback|refactor|debug|endpoint|algorithm|compiler)\b/i, w: 3 },
      { re: /\b(code|coding|function|class|bug|fix|api|database|schema|query|cli|backend|frontend|component|plugin|error|exception|optimize)\b/i, w: 2 },
      { re: /\b(script|test|app|build)\b/i, w: 1 },
      { re: /(代码|编程|报错|调试|重构|接口|数据库|正则|算法|单元测试|前端|后端|爬虫|组件|插件|编译|异常|函数|实现一个|开发一个|写个函数|写段代码)/, w: 3 },
      { re: /(脚本|开发|修复|程序|源码|类库|框架|网页|网站|小程序)/, w: 2 },
      { re: /(写个|写一个|优化|测试)/, w: 1 }
    ],
    image: [
      { re: /\b(midjourney|stable diffusion|dall-e|dalle|flux|photorealistic|cyberpunk|watercolor|oil painting|3d render|isometric|pixel art|aspect ratio|negative prompt|--ar)\b/i, w: 3 },
      { re: /\b(image|picture|photo|illustration|draw|paint|sketch|render|portrait|landscape|poster|logo|avatar|wallpaper|banner|anime|cinematic|lighting|composition|4k|8k)\b/i, w: 2 },
      { re: /\b(icon|art|scene|background)\b/i, w: 1 },
      { re: /(生成图片|生图|插画|海报|头像|壁纸|摄影|素描|油画|水彩|赛博朋克|二次元|动漫|写实|渲染|封面图|背景图|构图|光影|画幅|反向提示词|照片)/, w: 3 },
      { re: /(画一|画个|图片|图像|图标|logo|景深|特写|广角|俯拍|仰拍|比例)/i, w: 2 },
      { re: /(画|风格)/, w: 1 }
    ],
    data: [
      { re: /\b(dataset|csv|excel|spreadsheet|pandas|kpi|cohort|funnel|retention|regression|correlation|a\/b test|ab test|dashboard|visualization|forecast|churn)\b/i, w: 3 },
      { re: /\b(data|analyze|analysis|metrics|trend|statistics|chart|graph|plot|visualize|revenue|table)\b/i, w: 2 },
      { re: /\b(report|compare|summary)\b/i, w: 1 },
      { re: /(数据分析|报表|可视化|转化率|留存率|漏斗|相关性|回归|数据清洗|异常值|看板|同比|环比|指标|预测)/, w: 3 },
      { re: /(数据|分析|表格|图表|趋势|统计|分布|excel|csv|xlsx|销售数据|用户数据|财务数据)/i, w: 2 },
      { re: /(对比|汇总)/, w: 1 }
    ],
    translation: [
      { re: /\b(translate|translation|localize|localization|bilingual|proofread translation)\b/i, w: 4 },
      { re: /\b(to|into|from)\s+(english|chinese|japanese|korean|french|german|spanish|italian|russian|portuguese|arabic)\b/i, w: 3 },
      { re: /(翻译|译成|翻成|译为|中译英|英译中|日译中|中译日|本地化|双语对照|润色译文|信达雅)/, w: 4 },
      { re: /(英文版|中文版|日文版|韩文版|翻译成|转成英文|转成中文)/, w: 3 }
    ],
    writing: [
      { re: /\b(essay|article|blog|copywriting|story|novel|newsletter|press release|cover letter|resume|speech|memo|proposal|readme|linkedin|tweet|video script)\b/i, w: 3 },
      { re: /\b(write|email|letter|copy|summary|summarize|rewrite|polish|draft|outline|documentation|bio|storytelling)\b/i, w: 2 },
      { re: /\b(post|text|message|note)\b/i, w: 1 },
      { re: /(文章|博客|文案|故事|小说|演讲稿|提纲|大纲|公告|简历|求职信|周报|日报|小红书|公众号|推文|标题|视频脚本|口播稿|新闻稿|策划案|邮件|产品介绍|自我介绍)/, w: 3 },
      { re: /(写一封|写一篇|撰写|改写|润色|扩写|缩写|总结|摘要|草稿|通知|回信|回复邮件)/, w: 2 },
      { re: /(写|报告)/, w: 1 }
    ]
  };

  function normalizeText(text) {
    return String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\u00a0/g, ' ')
      .replace(/^\n+|\n+$/g, '');
  }

  function normalizeSettings(raw) {
    const requestType = raw?.requestType;
    return {
      enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_SETTINGS.enabled,
      language: VALID_LANGUAGES.has(raw?.language) ? raw.language : DEFAULT_SETTINGS.language,
      detailLevel: VALID_DETAILS.has(raw?.detailLevel) ? raw.detailLevel : DEFAULT_SETTINGS.detailLevel,
      requestType: VALID_TYPES.has(requestType) ? requestType : 'auto'
    };
  }

  function pick(lang, zh, en) {
    if (lang === 'en') return en;
    if (lang === 'bilingual') return zh === en ? zh : `${zh} / ${en}`;
    return zh;
  }

  function mark(text, inferred) {
    return inferred ? `${text} [inferred]` : text;
  }

  function capitalize(word) {
    return word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word;
  }

  function firstMatch(text, patterns) {
    for (const item of patterns) {
      const m = text.match(item.re);
      if (m) return typeof item.value === 'function' ? item.value(m) : item.value;
    }
    return null;
  }

  function collectAllMatches(text, patterns) {
    const found = [];
    for (const item of patterns) {
      if (item.re.test(text) && !found.includes(item.label)) found.push(item.label);
    }
    return found;
  }

  function detectTaskType(rawText) {
    const text = normalizeText(rawText);
    const scores = { coding: 0, image: 0, data: 0, translation: 0, writing: 0 };
    for (const [type, rules] of Object.entries(KEYWORD_RULES)) {
      for (const rule of rules) {
        if (rule.re.test(text)) scores[type] += rule.w;
      }
    }
    if (/(视频脚本|口播稿|短视频脚本|\bvideo script\b)/i.test(text)) {
      scores.writing += 3;
      scores.coding = Math.max(0, scores.coding - 2);
    }
    if (/^\s*(translate|翻译|把.+翻译|将.+翻译|中译英|英译中|日译中|中译日)/i.test(text)) {
      scores.translation += 3;
    } else if (/(翻译|译成|翻成|translate|translation|localize)/i.test(text) && !/(编程|代码|code|python|javascript)/i.test(text)) {
      scores.translation += 2;
    }
    let bestType = 'general';
    let bestScore = 1;
    for (const [type, score] of Object.entries(scores)) {
      if (score > bestScore) {
        bestScore = score;
        bestType = type;
      }
    }
    return bestType;
  }

  function extractLanguagePair(text) {
    const map = [
      { re: /(中译英|翻译成英文|翻译为英文|译成英文|翻成英文|英文版|转成英文|into english|to english)/i, src: '中文', srcEn: 'Chinese', tgt: '英文', tgtEn: 'English' },
      { re: /(英译中|翻译成中文|翻译为中文|译成中文|翻成中文|中文版|转成中文|into chinese|to chinese)/i, src: '英文', srcEn: 'English', tgt: '中文', tgtEn: 'Chinese' },
      { re: /(日译中|翻译成中文.*日)/i, src: '日语', srcEn: 'Japanese', tgt: '中文', tgtEn: 'Chinese' },
      { re: /(中译日|翻译成日语|翻译为日语|译成日文|into japanese|to japanese)/i, src: '中文', srcEn: 'Chinese', tgt: '日语', tgtEn: 'Japanese' },
      { re: /(翻译成韩语|翻译为韩语|译成韩文|into korean|to korean)/i, src: '自动识别', srcEn: 'Auto-detect', tgt: '韩语', tgtEn: 'Korean' },
      { re: /(翻译成法语|翻译为法语|译成法文|into french|to french)/i, src: '自动识别', srcEn: 'Auto-detect', tgt: '法语', tgtEn: 'French' },
      { re: /(翻译成德语|翻译为德语|译成德文|into german|to german)/i, src: '自动识别', srcEn: 'Auto-detect', tgt: '德语', tgtEn: 'German' },
      { re: /(翻译成西班牙语|翻译为西班牙语|into spanish|to spanish)/i, src: '自动识别', srcEn: 'Auto-detect', tgt: '西班牙语', tgtEn: 'Spanish' }
    ];
    for (const item of map) {
      if (item.re.test(text)) return item;
    }
    const fromTo = text.match(/from\s+(english|chinese|japanese|korean|french|german|spanish)\s+to\s+(english|chinese|japanese|korean|french|german|spanish)/i);
    if (fromTo) {
      const zh = { english: '英文', chinese: '中文', japanese: '日语', korean: '韩语', french: '法语', german: '德语', spanish: '西班牙语' };
      const s = fromTo[1].toLowerCase();
      const t = fromTo[2].toLowerCase();
      return { src: zh[s] || capitalize(s), srcEn: capitalize(s), tgt: zh[t] || capitalize(t), tgtEn: capitalize(t) };
    }
    return null;
  }

  function extractExplicitConstraints(text, lang) {
    const snippets = [];
    const clauses = text.split(/[。！？!?\n;；]+/).map((s) => s.trim()).filter(Boolean);
    const re = /(不要|不能|不得|避免|排除|必须|限制|不超过|以内|至少|仅限|只用|无需|别用|严格|\bmust\b|\bdo not\b|\bdon't\b|\bavoid\b|\bwithout\b|\bonly\b|\bno more than\b|\bat most\b|\bat least\b|\bunder \d+|\bmax \d+)/i;
    for (const clause of clauses) {
      if (re.test(clause) && clause.length <= 120) snippets.push(clause);
    }
    const lenMatch = text.match(/(\d+\s*(?:字|词|行|条|段|句话|words?|lines?|items?|sentences?|characters?))/i);
    if (lenMatch && !snippets.some((s) => s.includes(lenMatch[1]))) snippets.push(lenMatch[1]);
    return snippets.length ? snippets.join(lang === 'en' ? '; ' : '；') : null;
  }

  function extractExplicitFormat(text, lang) {
    const hasCue = (tokenRe) => [
      new RegExp(`(?:输出|导出|返回|生成|格式|转成|转为|换成|用|以|output|export|return|format|render|as|in|into|to)\\s*(?:为|成|个)?\\s*${tokenRe}`, 'i'),
      new RegExp(`${tokenRe}\\s*(?:格式|输出|表格|文件|形式|format|output|block)`, 'i')
    ].some((re) => re.test(text));
    const list = [
      { test: hasCue('json'), label: 'JSON' },
      { test: hasCue('csv'), label: 'CSV' },
      { test: hasCue('(?:markdown|md)'), label: 'Markdown' },
      { test: /(表格|table)/i.test(text), label: pick(lang, '表格', 'Table') },
      { test: /(列表|分点|bullet|list)/i.test(text), label: pick(lang, '分点列表', 'Bullet List') },
      { test: hasCue('html'), label: 'HTML' },
      { test: /(步骤|steps?)/i.test(text), label: pick(lang, '分步骤', 'Step-by-step') },
      { test: /(对比|comparison)/i.test(text), label: pick(lang, '对比结构', 'Comparison') },
      { test: /(双语对照|bilingual)/i.test(text), label: pick(lang, '双语对照', 'Bilingual') },
      { test: /(代码块|code block)/i.test(text), label: pick(lang, '代码块', 'Code Block') }
    ];
    const formats = [];
    for (const item of list) {
      if (item.test && !formats.includes(item.label)) formats.push(item.label);
    }
    return formats.length ? formats.join(lang === 'en' ? ', ' : '、') : null;
  }

  function extractNegativePrompt(text) {
    const matches = [];
    const zhRe = /(?:不要|避免|排除|去掉|禁止)([^，。；,;\n]{1,40})/g;
    let m;
    while ((m = zhRe.exec(text)) !== null) matches.push(m[1].trim());
    const enRe = /\b(?:negative prompt:|no |without |avoid |exclude )([^.,;\n]{1,40})/gi;
    while ((m = enRe.exec(text)) !== null) matches.push(m[1].trim());
    return matches.length ? matches.join(', ') : null;
  }

  function extractExplicitContext(text) {
    const m = text.match(/(?:背景[：:]|场景[：:]|用于|面向|针对|基于|context:\s*|given:\s*)([^。\n]{2,100})/i);
    return m ? m[0].trim() : null;
  }

  function buildTypeSpecificFields(rawText, type, lang, detailLevel) {
    if (type === 'coding') {
      const detectedLang = firstMatch(rawText, [
        { re: /\btypescript\b|\bts\b/i, value: 'TypeScript' },
        { re: /\bjavascript\b|\bjs\b|chrome extension|chrome 插件/i, value: 'JavaScript' },
        { re: /\bpython\b/i, value: 'Python' },
        { re: /\bgolang\b|\bgo语言\b|\b in go\b/i, value: 'Go' },
        { re: /\brust\b/i, value: 'Rust' },
        { re: /\bjava\b(?!script)/i, value: 'Java' },
        { re: /\bc\+\+\b/i, value: 'C++' },
        { re: /\bsql\b/i, value: 'SQL' },
        { re: /\bbash\b|\bshell\b/i, value: 'Bash / Shell' },
        { re: /\breact\b/i, value: 'React (JavaScript/TypeScript)' },
        { re: /\bvue\b/i, value: 'Vue' },
        { re: /\bhtml\b|\bcss\b/i, value: 'HTML / CSS' }
      ]);
      const detectedEnv = firstMatch(rawText, [
        { re: /(chrome extension|chrome 插件|浏览器插件)/i, value: pick(lang, 'Chrome 浏览器扩展（Manifest V3）', 'Chrome Extension (Manifest V3)') },
        { re: /\bnode\.?js\b/i, value: 'Node.js LTS' },
        { re: /(浏览器|browser|前端|frontend)/i, value: pick(lang, '现代浏览器环境（ES2022+）', 'Modern browser (ES2022+)') },
        { re: /\bdocker\b/i, value: 'Docker container' },
        { re: /\blinux\b|\bubuntu\b/i, value: 'Linux (Ubuntu)' },
        { re: /\bwindows\b/i, value: 'Windows' },
        { re: /\bmacos\b|\bmac\b/i, value: 'macOS' },
        { re: /(命令行|\bcli\b)/i, value: pick(lang, '本地命令行终端', 'Local CLI terminal') }
      ]);
      const ioHint = firstMatch(rawText, [
        { re: /(输入|输出|返回|参数|\binput\b|\boutput\b|\breturn\b)[^。\n]{0,80}/i, value: (m) => m[0].trim() }
      ]);
      const edgeDefault = detailLevel === 'detailed'
        ? pick(lang, '空输入/null/undefined、类型异常、大数据量或超时、重复调用、并发/竞态条件、异常捕获与友好错误提示', 'Empty/null/undefined input, invalid types, large payloads/timeouts, duplicate calls, concurrency/race conditions, error handling with clear messages')
        : pick(lang, '空输入、非法格式、边界数值、异常输入与错误提示', 'Empty input, invalid formats, boundary values, and error handling');
      return [
        { label: pick(lang, '编程语言', 'Language'), value: mark(detectedLang || pick(lang, '根据需求选择最合适语言（默认 Python 或 JavaScript）', 'Choose the most suitable language (default Python or JavaScript)'), !detectedLang) },
        { label: pick(lang, '运行环境', 'Environment'), value: mark(detectedEnv || pick(lang, '本地开发/标准最新稳定版运行环境，避免非必要依赖', 'Local standard latest-LTS runtime with minimal dependencies'), !detectedEnv) },
        { label: pick(lang, '输入与输出', 'Input / Output'), value: mark(ioHint || pick(lang, '明确函数/模块输入参数、返回结构与示例数据', 'Define input parameters, output schema, and sample input/output'), !ioHint) },
        { label: pick(lang, '边界条件', 'Edge Cases'), value: mark(edgeDefault, true) }
      ];
    }

    if (type === 'image') {
      const style = firstMatch(rawText, [
        { re: /(赛博朋克|cyberpunk)/i, value: pick(lang, '赛博朋克风格', 'Cyberpunk aesthetic') },
        { re: /(写实|照片级|photorealistic)/i, value: pick(lang, '照片级写实摄影', 'Photorealistic photography') },
        { re: /(二次元|动漫|anime)/i, value: pick(lang, '精致日系动漫插画', 'Refined anime illustration') },
        { re: /(电影感|cinematic)/i, value: pick(lang, '电影质感画面', 'Cinematic film look') },
        { re: /(水彩|watercolor)/i, value: pick(lang, '细腻水彩手绘', 'Delicate watercolor painting') },
        { re: /(油画|oil painting)/i, value: pick(lang, '经典厚涂油画', 'Classic impasto oil painting') },
        { re: /(极简|minimalist)/i, value: pick(lang, '极简主义设计', 'Minimalist design') },
        { re: /(像素|pixel art)/i, value: pick(lang, '复古像素艺术', 'Retro pixel art') },
        { re: /(3d|三维渲染|3d render)/i, value: pick(lang, '高质量 3D 渲染', 'High-detail 3D render') },
        { re: /(等距|isometric)/i, value: pick(lang, '等距视角插画', 'Isometric illustration') },
        { re: /(素描|sketch)/i, value: pick(lang, '铅笔素描线稿', 'Pencil sketch illustration') },
        { re: /(插画|illustration)/i, value: pick(lang, '现代商业插画', 'Modern editorial illustration') }
      ]);
      const composition = firstMatch(rawText, [
        { re: /(特写|close-?up)/i, value: pick(lang, '主体特写，浅景深虚化背景', 'Close-up shot with shallow depth of field') },
        { re: /(广角|远景|wide shot)/i, value: pick(lang, '广角远景，交代完整环境层次', 'Wide-angle shot showing full environment depth') },
        { re: /(俯拍|bird'?s eye|overhead)/i, value: pick(lang, '俯拍视角，突出几何排列', 'Overhead top-down perspective') },
        { re: /(仰拍|low angle)/i, value: pick(lang, '低角度仰拍，增强视觉张力', 'Low-angle shot for dramatic presence') },
        { re: /(对称|symmetrical)/i, value: pick(lang, '中心对称构图', 'Centered symmetrical composition') },
        { re: /(居中|centered)/i, value: pick(lang, '主体居中构图', 'Centered subject composition') },
        { re: /(三分法|rule of thirds)/i, value: pick(lang, '三分法构图', 'Rule-of-thirds composition') },
        { re: /(微距|macro)/i, value: pick(lang, '微距摄影构图', 'Macro photography framing') }
      ]);
      const lighting = firstMatch(rawText, [
        { re: /(霓虹|neon)/i, value: pick(lang, '冷暖对比霓虹反射光', 'Contrasting neon ambient reflections') },
        { re: /(黄金时刻|黄昏|golden hour|sunset|日落)/i, value: pick(lang, '柔和温暖的黄金时刻侧逆光', 'Warm golden-hour rim light') },
        { re: /(逆光|backlit)/i, value: pick(lang, '轮廓逆光，增强通透感', 'Backlit silhouette rim lighting') },
        { re: /(棚拍|studio)/i, value: pick(lang, '干净柔和的影棚布光', 'Clean soft studio lighting') },
        { re: /(月光|moonlight)/i, value: pick(lang, '清冷月光与微弱环境光', 'Cool moonlight with subtle ambient fill') },
        { re: /(自然光|daylight)/i, value: pick(lang, '通透自然日光', 'Crisp natural daylight') },
        { re: /(戏剧性|dramatic|体积光|volumetric)/i, value: pick(lang, '高反差戏剧性体积光', 'Dramatic volumetric lighting') }
      ]);
      const aspectMatch = rawText.match(/(?:--ar\s*)?(\b\d{1,2}\s*[:：]\s*\d{1,2}\b)/i);
      let aspectRatio = aspectMatch ? aspectMatch[1].replace(/\s|：/g, (c) => (c === '：' ? ':' : '')) : null;
      if (!aspectRatio) {
        aspectRatio = firstMatch(rawText, [
          { re: /(竖图|竖版|海报|壁纸|手机|portrait)/i, value: '9:16' },
          { re: /(横图|横版|封面|landscape|widescreen)/i, value: '16:9' },
          { re: /(方图|正方形|头像|logo|square|avatar)/i, value: '1:1' }
        ]);
      }
      const negPrompt = extractNegativePrompt(rawText);
      const subjectClean = rawText
        .replace(/(?:--ar\s*\d{1,2}\s*[:：]\s*\d{1,2}|\b\d{1,2}\s*[:：]\s*\d{1,2}\b)/gi, '')
        .replace(/(?:不要|避免|排除|去掉|禁止)[^，。；,;\n]*/g, '')
        .replace(/[，,；;。、]+/g, lang === 'en' ? ', ' : '，')
        .replace(/^[，,;\s]+|[，,;\s]+$/g, '')
        .trim();
      return [
        { label: pick(lang, '主体', 'Subject'), value: mark(subjectClean || rawText, !subjectClean) },
        { label: pick(lang, '风格', 'Style'), value: mark(style || pick(lang, '精致写实插画风，细节清晰、色彩协调', 'Polished realistic editorial style with crisp detail and balanced colors'), !style) },
        { label: pick(lang, '构图', 'Composition'), value: mark(composition || pick(lang, '三分法中景构图，主体突出、前中后景层次分明', 'Rule-of-thirds medium shot with clear foreground/background depth'), !composition) },
        { label: pick(lang, '光影', 'Lighting'), value: mark(lighting || pick(lang, '柔和自然主光配合轮廓光，明暗过渡细腻', 'Soft directional key light with subtle rim light and natural shadows'), !lighting) },
        { label: pick(lang, '画幅比例', 'Aspect Ratio'), value: mark(aspectRatio || '16:9', !aspectRatio) },
        { label: pick(lang, '反向提示词', 'Negative Prompt'), value: mark(negPrompt || pick(lang, '模糊、低分辨率、畸变、多余肢体、水印、乱码文字、过曝', 'blurry, low quality, distorted anatomy, extra limbs, watermark, garbled text, overexposed'), !negPrompt) }
      ];
    }

    if (type === 'data') {
      const source = firstMatch(rawText, [
        { re: /\b(csv|excel|xlsx|spreadsheet|sql|json|pandas|database|table)\b/i, value: (m) => m[0].toUpperCase() },
        { re: /(表格|报表|数据库|日志|问卷)/, value: (m) => m[0] }
      ]);
      const metrics = collectAllMatches(rawText, [
        { re: /(转化率|conversion)/i, label: pick(lang, '转化率', 'Conversion Rate') },
        { re: /(留存|retention)/i, label: pick(lang, '留存率', 'Retention') },
        { re: /(流失|churn)/i, label: pick(lang, '流失率', 'Churn') },
        { re: /(营收|收入|销售额|revenue|gmv)/i, label: pick(lang, '收入/GMV', 'Revenue/GMV') },
        { re: /(同比|环比|yoy|mom)/i, label: pick(lang, '同比/环比', 'YoY/MoM') },
        { re: /(趋势|trend)/i, label: pick(lang, '时间趋势', 'Trend') },
        { re: /(相关性|correlation)/i, label: pick(lang, '相关性', 'Correlation') },
        { re: /(异常|outlier|anomaly)/i, label: pick(lang, '异常值', 'Outliers') }
      ]);
      return [
        { label: pick(lang, '数据来源与格式', 'Data Source'), value: mark(source || pick(lang, '结构化表格数据（如 CSV / Excel），需先检查缺失值与异常值', 'Tabular dataset (e.g., CSV/Excel); check missing values and outliers first'), !source) },
        { label: pick(lang, '核心指标', 'Key Metrics'), value: mark(metrics.length ? metrics.join(lang === 'en' ? ', ' : '、') : pick(lang, '总量、均值/中位数、环比变化、核心分布与 Top-N 贡献项', 'Totals, mean/median, period-over-period change, distribution, and top-N drivers'), !metrics.length) },
        { label: pick(lang, '分析方法', 'Analysis Method'), value: mark(pick(lang, '数据质量校验 → 描述性统计 → 分组对比/归因分析 → 可执行建议', 'Data hygiene check → descriptive stats → segmented comparison → actionable recommendations'), true) },
        { label: pick(lang, '图表呈现', 'Visualization'), value: mark(pick(lang, '按结论推荐折线图（趋势）、柱状图（对比）或散点图（相关）及表格摘要', 'Recommend line (trends), bar (comparison), or scatter (correlation) charts plus a summary table'), true) }
      ];
    }

    if (type === 'translation') {
      const pair = extractLanguagePair(rawText);
      const tone = firstMatch(rawText, [
        { re: /(地道|自然|口语|casual|idiomatic)/i, value: pick(lang, '自然地道、符合目标语言母语表达习惯', 'Natural, idiomatic target-language phrasing') },
        { re: /(正式|商务|专业|学术|formal|business|academic|technical)/i, value: pick(lang, '正式/专业书面语，术语准确一致', 'Formal/professional register with consistent terminology') }
      ]);
      return [
        { label: pick(lang, '源语言', 'Source Language'), value: mark(pair ? pick(lang, pair.src, pair.srcEn) : pick(lang, '自动检测源语言', 'Auto-detect source language'), !pair) },
        { label: pick(lang, '目标语言', 'Target Language'), value: mark(pair ? pick(lang, pair.tgt, pair.tgtEn) : pick(lang, '与用户预期一致的目标语言（默认英文/中文互译）', 'Target language inferred from context (default EN/ZH pair)'), !pair) },
        { label: pick(lang, '语域与术语', 'Register & Glossary'), value: mark(tone || pick(lang, '忠实原意、流畅自然，专有名词与行业术语保持统一', 'Faithful and fluent; keep proper nouns and domain terms consistent'), !tone) },
        { label: pick(lang, '格式保留规则', 'Formatting Rules'), value: mark(pick(lang, '保留原有段落、标点层级、数字、变量占位符、代码与链接', 'Preserve paragraphs, markdown, numbers, placeholders, code, and URLs'), true) }
      ];
    }

    if (type === 'writing') {
      const audience = firstMatch(rawText, [
        { re: /(初学者|新手|小白|beginner)/i, value: pick(lang, '初学者 / 非专业读者', 'Beginners / non-technical readers') },
        { re: /(老板|管理层|领导|executive|stakeholder)/i, value: pick(lang, '管理层 / 决策者', 'Executives / decision-makers') },
        { re: /(客户|顾客|用户|customer|client)/i, value: pick(lang, '客户 / 终端用户', 'Customers / end users') },
        { re: /(开发者|工程师|技术人员|developer|engineer)/i, value: pick(lang, '开发者 / 技术团队', 'Developers / technical audience') }
      ]);
      const tone = firstMatch(rawText, [
        { re: /(正式|商务|专业|严肃|formal|professional)/i, value: pick(lang, '正式、专业、克制', 'Formal, professional, concise') },
        { re: /(轻松|幽默|亲切|活泼|casual|friendly|witty)/i, value: pick(lang, '轻松自然、有亲和力', 'Casual, approachable, engaging') },
        { re: /(简洁|精炼|直接|concise|brief)/i, value: pick(lang, '精炼直接、直击重点', 'Direct, crisp, punchy') },
        { re: /(说服|营销|种草|persuasive|marketing)/i, value: pick(lang, '有说服力、突出核心价值', 'Persuasive and value-focused') }
      ]);
      const lenMatch = rawText.match(/(\d+\s*(?:字|词|段|words?|paragraphs?|lines?))/i);
      return [
        { label: pick(lang, '目标读者', 'Audience'), value: mark(audience || pick(lang, '具备基础背景知识的通用目标读者', 'General target readers with basic context'), !audience) },
        { label: pick(lang, '语气风格', 'Tone'), value: mark(tone || pick(lang, '清晰专业、自然可读，避免空话与套话', 'Clear, natural, and credible without filler'), !tone) },
        { label: pick(lang, '篇幅长度', 'Length'), value: mark(lenMatch ? lenMatch[1] : pick(lang, '适中篇幅（约 300–600 字，按信息密度弹性调整）', 'Moderate length (~200–500 words, adjusted to substance)'), !lenMatch) },
        { label: pick(lang, '文章结构', 'Structure'), value: mark(pick(lang, '开头核心结论/钩子 → 分点正文/论据 → 清晰收尾或行动号召', 'Hook/key takeaway → structured body points → clear conclusion or CTA'), true) }
      ];
    }

    return [
      { label: pick(lang, '建议角色', 'Suggested Role'), value: mark(pick(lang, '具备对应领域经验的资深助手，能直接给出可执行结论', 'Experienced domain specialist able to deliver directly actionable guidance'), true) },
      { label: pick(lang, '任务范围', 'Scope'), value: mark(pick(lang, '聚焦当前核心问题，区分已确认事实与合理假设', 'Stay focused on the core request and separate facts from assumptions'), true) },
      { label: pick(lang, '默认前提', 'Assumptions'), value: mark(pick(lang, '如需补充信息，先按最常见场景给出完整方案，并在结尾列出 1–3 个澄清问题', 'Deliver a complete best-effort answer first, then list 1–3 optional clarifying questions if needed'), true) }
    ];
  }

  function getDefaultContext(type, lang) {
    const map = {
      coding: pick(lang, '用于直接开发、调试或代码审查，希望答案可直接运行或集成', 'Intended for direct implementation, debugging, or review with runnable output'),
      writing: pick(lang, '用于实际沟通或内容发布，需要逻辑顺畅且可直接复制使用', 'Intended for real communication or publishing, ready to copy and send'),
      image: pick(lang, '用于 AI 绘画/图像生成模型，需具体、可视觉化且无歧义的描述', 'Intended for an image generation model requiring concrete, visual phrasing'),
      data: pick(lang, '用于业务或技术决策分析，需要兼顾数据准确性与结论可读性', 'Intended for analytical decision-making with clear evidence and takeaways'),
      translation: pick(lang, '需在保留原意与格式的前提下完成高质量本地化表达', 'Requires faithful, fluent translation preserving original intent and formatting'),
      general: pick(lang, '用户希望直接获得结构清晰、可执行且减少追问的答复', 'User wants a clear, actionable answer with minimal back-and-forth')
    };
    return map[type] || map.general;
  }

  function getDefaultConstraints(type, lang, detailLevel) {
    const base = {
      coding: pick(lang, '优先采用简洁可维护实现；不引入无关依赖；明确注释关键逻辑与假设', 'Keep implementation clean and maintainable; avoid unnecessary dependencies; note key assumptions'),
      writing: pick(lang, '避免陈词滥调与冗长铺垫；事实表达克制，不编造未经确认的数据', 'Avoid clichés and fluff; do not fabricate unverified facts or metrics'),
      image: pick(lang, '描述具体可视元素而非抽象形容词；避免相互冲突的风格与光线要求', 'Use concrete visual descriptors rather than vague adjectives; avoid conflicting style/lighting cues'),
      data: pick(lang, '明确区分事实数据与推断结论；注明缺失值或样本量限制；不虚构数值', 'Separate observed data from hypotheses; note missing data or sample caveats; never fabricate figures'),
      translation: pick(lang, '禁止漏译、随意增删或过度意译；专有名词与数字务必核对准确', 'Do not omit or fabricate content; keep terminology, names, and numbers accurate'),
      general: pick(lang, '语言精炼、重点突出；不编造事实；如存在不确定处请明确标注', 'Be concise and structured; do not fabricate facts; explicitly flag any uncertainty')
    };
    if (detailLevel === 'detailed') {
      return `${base[type] || base.general}${pick(lang, '；若存在多种可行方案，说明取舍并给出推荐项', '; if multiple viable approaches exist, state trade-offs and recommend one')}`;
    }
    return base[type] || base.general;
  }

  function getDefaultFormat(type, lang) {
    const map = {
      coding: pick(lang, '简要思路 + 完整可直接运行的代码块 + 关键使用示例与注意事项', 'Brief approach + complete runnable code block + usage example and notes'),
      writing: pick(lang, '可直接使用的完整正文（如含标题或要点请使用清晰的 Markdown 层级）', 'Ready-to-use final text with clean Markdown headings or bullets if helpful'),
      image: pick(lang, '1) 可直接复制的主提示词（英文优先或按需） 2) 反向提示词 3) 推荐参数（比例/构图）', '1) Copy-ready main prompt 2) Negative prompt 3) Recommended parameters (aspect ratio/framing)'),
      data: pick(lang, '核心结论摘要 → 关键指标表格 → 分维洞察与异常点 → 下一步建议清单', 'Executive summary → key metrics table → segmented insights/anomalies → action checklist'),
      translation: pick(lang, '最终译文（若涉及专业术语，附简短术语对照表与润色说明）', 'Final translation (plus a short glossary or nuance notes if terminology matters)'),
      general: pick(lang, '先给核心结论，再按清晰的 Markdown 分点展开，必要时附简要示例', 'Lead with the direct answer, then structured bullet points and a brief example if useful')
    };
    return map[type] || map.general;
  }

  function getDefaultCriteria(type, lang, detailLevel) {
    const standard = {
      coding: pick(lang, '代码无语法错误、覆盖主要边界条件、依赖清晰，用户可直接复制运行或验证', 'Syntactically correct, handles key edge cases, clear dependencies, ready to run and verify'),
      writing: pick(lang, '覆盖全部核心信息、语气贴合目标读者、结构清晰、无错别字或冗余废话', 'Covers all key points, matches audience and tone, well-structured, free of errors or filler'),
      image: pick(lang, '六项视觉要素完整无冲突，描述可直接粘贴到图像模型且排除项清晰', 'All 6 visual parameters coherent and conflict-free, directly usable in an image model'),
      data: pick(lang, '计算口径明确、结论有数据支撑、指出局限性并给出至少 2 条可执行建议', 'Clear metric definitions, evidence-backed insights, caveats noted, at least 2 actionable next steps'),
      translation: pick(lang, '忠实原意、读起来自然地道、术语前后一致、格式与数值完整保留', 'Accurate meaning, natural flow, consistent terminology, formatting and numbers intact'),
      general: pick(lang, '直接回答核心诉求、逻辑完整、无需反复追问即可继续推进下一步', 'Directly solves the core ask, logically complete, actionable without unnecessary follow-up')
    };
    if (detailLevel === 'detailed') {
      const extra = {
        coding: pick(lang, '；同时附带最小测试思路或预期输出校验点', '; include minimal test cases or expected-output checks'),
        writing: pick(lang, '；如有关键取舍，附 1–2 个备选标题或开头版本', '; optionally provide 1–2 alternative headlines or opening hooks'),
        image: pick(lang, '；如目标工具不支持反向提示词，将排除要求自然融入正向描述', '; if the target model lacks negative prompt support, integrate exclusions into the main prompt'),
        data: pick(lang, '；标注需用户补充确认的字段或时间范围', '; flag any dataset columns or date ranges that need confirmation'),
        translation: pick(lang, '；对易歧义词句给出简短注释说明选词理由', '; briefly annotate any ambiguous phrases and word choices'),
        general: pick(lang, '；末尾附简短自检清单或可选深化方向', '; include a quick verification checklist or optional next steps')
      };
      return `${standard[type] || standard.general}${extra[type] || extra.general}`;
    }
    return standard[type] || standard.general;
  }

  function convertPrompt(rawText, options) {
    const cleaned = normalizeText(rawText);
    const settings = normalizeSettings(options);
    const lang = settings.language;
    const detailLevel = settings.detailLevel;
    const detectedType = detectTaskType(cleaned);
    const type = settings.requestType !== 'auto' ? settings.requestType : detectedType;
    const typeLabel = pick(lang, TYPE_LABELS[type].zh, TYPE_LABELS[type].en);

    const explicitContext = extractExplicitContext(cleaned);
    const explicitConstraints = extractExplicitConstraints(cleaned, lang);
    const explicitFormat = extractExplicitFormat(cleaned, lang);
    const sep = lang === 'en' ? '; ' : '；';

    const goalVal = cleaned;
    const contextVal = explicitContext
      ? `${explicitContext}${sep}${getDefaultContext(type, lang)} [inferred]`
      : mark(getDefaultContext(type, lang), true);
    const constraintsVal = explicitConstraints
      ? `${explicitConstraints}${sep}${getDefaultConstraints(type, lang, detailLevel)} [inferred]`
      : mark(getDefaultConstraints(type, lang, detailLevel), true);
    const formatVal = explicitFormat || mark(getDefaultFormat(type, lang), true);
    const criteriaVal = mark(getDefaultCriteria(type, lang, detailLevel), true);
    const typeFields = buildTypeSpecificFields(cleaned, type, lang, detailLevel);

    const h = {
      type: pick(lang, '任务类型', 'Task Type'),
      goal: pick(lang, '目标', 'Goal'),
      context: pick(lang, '背景', 'Context'),
      details: pick(lang, '专项参数', 'Task Details'),
      constraints: pick(lang, '约束', 'Constraints'),
      format: pick(lang, '输出格式', 'Output Format'),
      criteria: pick(lang, '验收标准', 'Acceptance Criteria'),
      execNote: pick(lang, '执行要求', 'Execution Note')
    };

    let text;
    if (detailLevel === 'brief') {
      const compactFields = typeFields.map((f) => `${f.label}: ${f.value}`).join(' | ');
      text = [
        `[${h.type}: ${typeLabel}]`,
        `${h.goal}: ${goalVal}`,
        `${h.context}: ${contextVal}`,
        `${h.details}: ${compactFields}`,
        `${h.constraints}: ${constraintsVal}`,
        `${h.format}: ${formatVal}`,
        `${h.criteria}: ${criteriaVal}`
      ].join('\n');
    } else {
      const lines = [
        `# ${pick(lang, '结构化提示词', 'Structured Prompt')} (${h.type}: ${typeLabel})`,
        '',
        `## ${h.goal}`,
        goalVal,
        '',
        `## ${h.context}`,
        contextVal,
        '',
        `## ${h.details}`,
        ...typeFields.map((f) => `- **${f.label}**: ${f.value}`),
        '',
        `## ${h.constraints}`,
        `- ${constraintsVal}`,
        '',
        `## ${h.format}`,
        `- ${formatVal}`,
        '',
        `## ${h.criteria}`,
        `- ${criteriaVal}`
      ];
      if (detailLevel === 'detailed') {
        lines.push(
          '',
          `## ${h.execNote}`,
          `- ${pick(lang, '标注为 [inferred] 的内容为自动推断默认值；若与实际意图有偏差，请以我的原始目标为准并简要说明你的假设。', 'Items marked [inferred] are auto-filled defaults; if anything conflicts with the core goal, prioritize the goal and briefly state your assumptions.')}`,
          `- ${pick(lang, '请直接交付可执行的最终结果，避免无意义的开场白；如必须澄清，仅在结尾列出最多 3 个关键问题。', 'Deliver the actionable result directly without filler; if clarification is strictly required, list at most 3 key questions at the end.')}`
        );
      }
      text = lines.join('\n');
    }

    return {
      text,
      type,
      detectedType,
      typeLabel,
      typeLabelZh: TYPE_LABELS[type].zh,
      typeLabelEn: TYPE_LABELS[type].en
    };
  }

  function buildStructuredPrompt(rawText, options) {
    return convertPrompt(rawText, options).text;
  }

  return {
    DEFAULT_SETTINGS,
    VALID_LANGUAGES,
    VALID_DETAILS,
    VALID_TYPES,
    TYPE_LABELS,
    normalizeText,
    normalizeSettings,
    detectTaskType,
    convertPrompt,
    buildStructuredPrompt
  };
});
