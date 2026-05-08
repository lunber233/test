// ============================================
// 非遗地图 — GeoJSON 加载器
// 使用阿里云 DataV GeoJSON API
// ============================================

const GEOJSON_BASE_URL = 'https://geo.datav.aliyun.com/areas_v3/bound';

// 省份名称 => 行政区划编码 (adcode) 映射表
const PROVINCE_ADCODE_MAP = {
    '北京市': 110000, '天津市': 120000, '河北省': 130000, '山西省': 140000,
    '内蒙古自治区': 150000, '辽宁省': 210000, '吉林省': 220000, '黑龙江省': 230000,
    '上海市': 310000, '江苏省': 320000, '浙江省': 330000, '安徽省': 340000,
    '福建省': 350000, '江西省': 360000, '山东省': 370000, '河南省': 410000,
    '湖北省': 420000, '湖南省': 430000, '广东省': 440000, '广西壮族自治区': 450000,
    '海南省': 460000, '重庆市': 500000, '四川省': 510000, '贵州省': 520000,
    '云南省': 530000, '西藏自治区': 540000, '陕西省': 610000, '甘肃省': 620000,
    '青海省': 630000, '宁夏回族自治区': 640000, '新疆维吾尔自治区': 650000,
    '台湾省': 710000, '香港特别行政区': 810000, '澳门特别行政区': 820000
};

// adcode => 省份名称（反向映射）
const ADCODE_PROVINCE_MAP = {};
for (const [name, code] of Object.entries(PROVINCE_ADCODE_MAP)) {
    ADCODE_PROVINCE_MAP[code] = name;
}

// GeoJSON 缓存
const geoJsonCache = new Map();

/**
 * 加载全国省级 GeoJSON
 */
async function loadChinaGeoJSON() {
    if (geoJsonCache.has('china')) {
        return geoJsonCache.get('china');
    }
    try {
        const response = await fetch(`${GEOJSON_BASE_URL}/100000_full.json`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        geoJsonCache.set('china', data);
        return data;
    } catch (error) {
        console.error('加载全国 GeoJSON 失败:', error);
        throw error;
    }
}

/**
 * 动态加载指定省份的市级 GeoJSON
 * @param {number|string} adcode - 省级行政区划编码
 */
async function loadProvinceGeoJSON(adcode) {
    const cacheKey = `province_${adcode}`;
    if (geoJsonCache.has(cacheKey)) {
        return geoJsonCache.get(cacheKey);
    }
    try {
        const response = await fetch(`${GEOJSON_BASE_URL}/${adcode}_full.json`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        geoJsonCache.set(cacheKey, data);
        return data;
    } catch (error) {
        console.error(`加载省级 GeoJSON 失败 (adcode=${adcode}):`, error);
        throw error;
    }
}

/**
 * 根据省份名称获取 adcode
 */
function getProvinceAdcode(provinceName) {
    return PROVINCE_ADCODE_MAP[provinceName] || null;
}

/**
 * 根据 adcode 获取省份名称
 */
function getProvinceNameByAdcode(adcode) {
    return ADCODE_PROVINCE_MAP[adcode] || null;
}

/**
 * 从 GeoJSON feature 中提取省份名称
 * 兼容不同数据源的 properties 字段名
 */
function getFeatureName(feature) {
    const props = feature.properties || {};
    return props.name || props.NAME || props.Name || '';
}

/**
 * 标准化省份名称（处理"省"、"市"、"自治区"等后缀）
 */
function normalizeProvinceName(name) {
    if (!name) return '';
    // 如果 name 已经在映射表中，直接返回
    if (PROVINCE_ADCODE_MAP[name]) return name;
    
    // 尝试各种后缀匹配
    const suffixes = ['省', '市', '自治区', '特别行政区'];
    for (const suffix of suffixes) {
        if (name.endsWith(suffix)) {
            const base = name.slice(0, -suffix.length);
            for (const fullName of Object.keys(PROVINCE_ADCODE_MAP)) {
                if (fullName.startsWith(base)) return fullName;
            }
        }
    }
    
    // 反过来：给 name 加后缀匹配
    for (const suffix of suffixes) {
        const candidate = name + suffix;
        if (PROVINCE_ADCODE_MAP[candidate]) return candidate;
    }
    
    // 特殊处理
    const specialMap = {
        '内蒙古': '内蒙古自治区',
        '广西': '广西壮族自治区',
        '西藏': '西藏自治区',
        '宁夏': '宁夏回族自治区',
        '新疆': '新疆维吾尔自治区',
        '香港': '香港特别行政区',
        '澳门': '澳门特别行政区'
    };
    if (specialMap[name]) return specialMap[name];
    
    return name;
}

/**
 * 从 GeoJSON 构建 echarts map 注册名称
 */
function registerMapName(adcode) {
    return adcode === 'china' ? 'china' : `province_${adcode}`;
}
