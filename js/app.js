// ============================================
// 非遗地图交互信息平台 — 主应用逻辑
// ============================================

class ICHMapApp {
    constructor() {
        this.chart = null;
        this.viewLevel = 'national'; // 'national' | 'province'
        this.currentProvince = null;
        this.currentProvinceAdcode = null;
        this.selectedTypes = [];
        this.searchKeyword = '';
        this.zoomThreshold = 0.6; // 市级视图缩小到此值以下返回全国
        this.isLoading = true;
        this.hoveredRegion = null; // 当前鼠标悬停的地图区域
        this.isPanelCollapsed = false; // 筛选面板是否收起
        
        this.init();
    }
    
    async init() {
        this.initChart();
        this.bindPanelEvents();
        
        try {
            const chinaGeoJson = await loadChinaGeoJSON();
            echarts.registerMap('china', chinaGeoJson);
            this.renderNationalView();
            this.updateResultCount();
            this.hideLoading();
        } catch (error) {
            this.showToast('地图数据加载失败，请刷新页面重试');
            console.error(error);
        }
    }
    
    initChart() {
        const container = document.getElementById('map-container');
        this.chart = echarts.init(container);
        
        // 响应式
        window.addEventListener('resize', () => {
            this.chart.resize();
        });
        
        // 点击事件 — 地图区域点击
        this.chart.on('click', (params) => {
            if (params.componentType === 'series') {
                this.onMapClick(params);
            }
        });
        
        // 鼠标悬停记录当前区域（用于右键菜单）
        this.chart.on('mouseover', (params) => {
            if (params.componentType === 'series') {
                this.hoveredRegion = params;
            }
        });
        
        this.chart.on('mouseout', () => {
            this.hoveredRegion = null;
        });
        
        // 右键菜单
        container.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            if (this.hoveredRegion) {
                this.showContextMenu(e, this.hoveredRegion);
            }
        });
        
        // 点击其他地方关闭右键菜单
        document.addEventListener('click', (e) => {
            const menu = document.getElementById('context-menu');
            if (menu && menu.classList.contains('show') && !menu.contains(e.target)) {
                this.hideContextMenu();
            }
        });
        
        document.addEventListener('contextmenu', (e) => {
            const menu = document.getElementById('context-menu');
            const container = document.getElementById('map-container');
            if (menu && menu.classList.contains('show') && !container.contains(e.target)) {
                this.hideContextMenu();
            }
        });
        
        // 滚轮缩放监听
        this.chart.on('georoam', () => {
            this.onGeoRoam();
        });
    }
    
    // ============================================
    // 视图渲染
    // ============================================
    
    renderNationalView() {
        this.viewLevel = 'national';
        this.currentProvince = null;
        this.currentProvinceAdcode = null;
        
        const counts = getProvincesWithCount(this.selectedTypes, this.searchKeyword);
        const data = Object.entries(counts).map(([name, value]) => ({
            name: name,
            value: value,
            fullName: name
        }));
        
        const option = this.buildMapOption('china', data, '全国视图');
        this.chart.setOption(option, true);
        
        // 重置 UI
        document.getElementById('back-btn').classList.add('hidden');
        document.getElementById('view-label').textContent = '全国视图';
        document.getElementById('detail-title').textContent = '点击地图查看详情';
        this.renderDetailList([]);
        this.updateResultCount();
    }
    
    async renderProvinceView(provinceName) {
        const adcode = getProvinceAdcode(provinceName);
        if (!adcode) {
            this.showToast('未找到该省份数据');
            return;
        }
        
        this.showLoading();
        
        try {
            const provinceGeoJson = await loadProvinceGeoJSON(adcode);
            const mapName = registerMapName(adcode);
            echarts.registerMap(mapName, provinceGeoJson);
            
            this.viewLevel = 'province';
            this.currentProvince = provinceName;
            this.currentProvinceAdcode = adcode;
            
            // 从 GeoJSON features 中提取城市名，反向匹配数据
            const data = [];
            const features = provinceGeoJson.features || [];
            for (const feature of features) {
                const geoName = getFeatureName(feature);
                if (!geoName) continue;
                
                // 尝试匹配数据中的城市名
                const matchedCity = matchCityName(geoName, provinceName);
                let count = 0;
                if (matchedCity) {
                    const heritages = getHeritagesByCity(provinceName, matchedCity);
                    count = this.filterHeritages(heritages).length;
                }
                
                data.push({
                    name: geoName,
                    value: count,
                    fullName: matchedCity || geoName
                });
            }
            
            const option = this.buildMapOption(mapName, data, provinceName);
            this.chart.setOption(option, true);
            
            // 更新 UI
            document.getElementById('back-btn').classList.remove('hidden');
            document.getElementById('view-label').textContent = provinceName;
            document.getElementById('detail-title').textContent = `${provinceName} — 非遗列表`;
            
            // 加载该省所有非遗到详情面板
            const heritages = getHeritagesByProvince(provinceName);
            const filtered = this.filterHeritages(heritages);
            this.renderDetailList(filtered);
            this.updateResultCount();
            
            this.hideLoading();
        } catch (error) {
            this.hideLoading();
            this.showToast('市级地图数据加载失败');
            console.error(error);
        }
    }
    
    buildMapOption(mapName, data, viewLabel) {
        const maxCount = Math.max(...data.map(d => d.value), 1);
        
        return {
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'item',
                backgroundColor: 'rgba(61, 43, 31, 0.95)',
                borderColor: 'transparent',
                borderRadius: 8,
                padding: [10, 14],
                textStyle: {
                    color: '#FFF',
                    fontSize: 13
                },
                formatter: (params) => {
                    const name = params.data?.fullName || params.name;
                    const value = params.value || 0;
                    if (value > 0) {
                        return `<div style="font-weight:600">${name}</div>` +
                               `<div style="font-size:12px;margin-top:4px;opacity:0.85">非遗项目: ${value} 项</div>`;
                    }
                    return `<div style="font-weight:600">${name}</div>` +
                           `<div style="font-size:12px;margin-top:4px;opacity:0.6">暂无匹配非遗</div>`;
                }
            },
            series: [{
                type: 'map',
                map: mapName,
                roam: true,
                zoom: 1,
                scaleLimit: {
                    min: 0.5,
                    max: 5
                },
                label: {
                    show: false
                },
                emphasis: {
                    label: {
                        show: true,
                        fontSize: 12,
                        color: '#3D2B1F',
                        fontWeight: 500
                    },
                    itemStyle: {
                        areaColor: '#CD853F',
                        shadowColor: 'rgba(139, 69, 19, 0.3)',
                        shadowBlur: 12,
                        shadowOffsetX: 0,
                        shadowOffsetY: 4
                    }
                },
                select: {
                    disabled: true
                },
                itemStyle: {
                    borderColor: '#B8A99A',
                    borderWidth: 1,
                    areaColor: (params) => {
                        const val = params.value || 0;
                        return this.getColorByCount(val, maxCount);
                    }
                },
                data: data.map(d => ({
                    name: d.name,
                    value: d.value,
                    fullName: d.fullName,
                    itemStyle: {
                        areaColor: this.getColorByCount(d.value, maxCount)
                    }
                }))
            }]
        };
    }
    
    getColorByCount(count, maxCount) {
        if (count === 0) return '#D5CCC0';
        if (maxCount <= 5) {
            return count >= 3 ? '#A67B5B' : count >= 1 ? '#C4A882' : '#D5CCC0';
        }
        const ratio = count / maxCount;
        if (ratio > 0.6) return '#8B4513';
        if (ratio > 0.35) return '#A67B5B';
        if (ratio > 0.15) return '#C4A882';
        return '#DED5C8';
    }
    
    // ============================================
    // 事件处理
    // ============================================
    
    onMapClick(params) {
        if (this.viewLevel === 'national') {
            // 找到完整的省份名称
            const fullName = this.findProvinceFullName(params.name);
            if (fullName) {
                this.renderProvinceView(fullName);
            }
        } else if (this.viewLevel === 'province') {
            // 市级视图：显示该市详情
            const cityName = params.data?.fullName || params.name;
            this.showCityDetail(cityName);
        }
    }
    
    onGeoRoam() {
        // 市级视图下，缩放到阈值以下自动返回
        if (this.viewLevel === 'province') {
            const zoom = this.chart.getOption()?.series?.[0]?.zoom || 1;
            if (zoom < this.zoomThreshold) {
                this.renderNationalView();
            }
        }
    }
    
    findProvinceFullName(geoName) {
        if (!geoName) return null;
        const provinces = Object.keys(PROVINCE_CITIES);
        
        // 直接匹配（GeoJSON 中的名称通常带后缀，如"广东省"）
        for (const p of provinces) {
            if (p === geoName) return p;
        }
        
        // 去掉后缀再匹配
        const cleanGeo = geoName.replace(/(省|自治区|市|特别行政区)$/, '');
        for (const p of provinces) {
            const cleanP = p.replace(/(省|自治区|市|特别行政区)$/, '');
            if (cleanP === cleanGeo) return p;
        }
        
        // 标准化匹配
        const normalized = normalizeProvinceName(geoName);
        if (PROVINCE_CITIES[normalized]) return normalized;
        
        return null;
    }
    
    showCityDetail(cityName) {
        if (!this.currentProvince || !cityName) return;
        
        // 使用 data.js 中的 matchCityName 精确匹配城市名
        const fullCityName = matchCityName(cityName, this.currentProvince) || cityName;
        
        const heritages = getHeritagesByCity(this.currentProvince, fullCityName);
        const filtered = this.filterHeritages(heritages);
        
        document.getElementById('detail-title').textContent = 
            `${this.currentProvince} · ${fullCityName} — 非遗列表（${filtered.length}项）`;
        this.renderDetailList(filtered);
        this.updateCityCount(fullCityName);
    }
    
    // ============================================
    // 筛选面板
    // ============================================
    
    bindPanelEvents() {
        // 类别多选
        const checkboxes = document.querySelectorAll('.category-checkbox');
        checkboxes.forEach(cb => {
            cb.addEventListener('change', () => {
                this.selectedTypes = Array.from(checkboxes)
                    .filter(c => c.checked)
                    .map(c => c.value);
                this.onFilterChange();
            });
        });
        
        // 搜索框
        const searchInput = document.getElementById('search-input');
        let searchTimer = null;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                this.searchKeyword = e.target.value;
                this.onFilterChange();
            }, 300);
        });
        
        // 重置按钮
        document.getElementById('reset-btn').addEventListener('click', () => {
            this.resetFilters();
        });
        
        // 返回按钮
        document.getElementById('back-btn').addEventListener('click', () => {
            this.renderNationalView();
        });
        
        // 面板切换按钮
        document.getElementById('panel-toggle').addEventListener('click', () => {
            this.togglePanel();
        });
    }
    
    onFilterChange() {
        // 更新地图着色
        if (this.viewLevel === 'national') {
            this.renderNationalView();
        } else if (this.viewLevel === 'province') {
            this.renderProvinceView(this.currentProvince);
        }
        this.updateResultCount();
    }
    
    resetFilters() {
        // 清空类别
        document.querySelectorAll('.category-checkbox').forEach(cb => {
            cb.checked = false;
        });
        this.selectedTypes = [];
        
        // 清空搜索
        document.getElementById('search-input').value = '';
        this.searchKeyword = '';
        
        // 返回全国视图
        this.renderNationalView();
        this.updateResultCount();
        this.showToast('已重置所有筛选条件');
    }
    
    filterHeritages(heritages) {
        let result = heritages;
        
        if (this.selectedTypes.length > 0) {
            result = result.filter(h => this.selectedTypes.includes(h.type));
        }
        
        if (this.searchKeyword.trim()) {
            const kw = this.searchKeyword.trim().toLowerCase();
            result = result.filter(h =>
                h.name.toLowerCase().includes(kw) ||
                h.city.toLowerCase().includes(kw) ||
                h.intro.toLowerCase().includes(kw)
            );
        }
        
        return result;
    }
    
    // ============================================
    // 详情列表渲染
    // ============================================
    
    renderDetailList(heritages) {
        const container = document.getElementById('detail-list');
        
        if (heritages.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <path d="M9 6l6 6-6 6"/>
                    </svg>
                    <p>暂无数据</p>
                </div>
            `;
            return;
        }
        
        container.innerHTML = heritages.map(h => {
            const searchUrl = `https://www.bing.com/search?q=site%3Aihchina.cn+${encodeURIComponent(h.name)}`;
            return `
                <div class="heritage-card" data-id="${h.id}" data-url="${searchUrl}">
                    <div class="heritage-header">
                        <span class="heritage-name">${h.name}</span>
                        <span class="heritage-level level-${h.level === '国家级' ? 'national' : h.level === '省级' ? 'provincial' : 'city'}">${h.level}</span>
                    </div>
                    <div class="heritage-meta">
                        <span class="heritage-type">${h.type}</span>
                        <span class="heritage-location">${h.province} · ${h.city}</span>
                    </div>
                    <div class="heritage-intro">${h.intro}</div>
                </div>
            `;
        }).join('');
        
        // 绑定点击事件：打开中国非物质文化遗产网搜索
        container.querySelectorAll('.heritage-card').forEach(card => {
            card.addEventListener('click', () => {
                const url = card.dataset.url;
                if (url) {
                    window.open(url, '_blank');
                }
            });
        });
    }
    
    updateResultCount() {
        let count = 0;
        
        if (this.viewLevel === 'national') {
            // 全国视图：显示全局筛选后的总数
            count = getHeritagesByFilter(this.selectedTypes, this.searchKeyword).length;
        } else if (this.viewLevel === 'province') {
            // 省级视图：显示当前省份的非遗数量
            const heritages = getHeritagesByProvince(this.currentProvince);
            count = this.filterHeritages(heritages).length;
        }
        
        document.getElementById('result-count').textContent = count;
    }
    
    /**
     * 更新地区统计（用于点击具体城市时）
     */
    updateCityCount(cityName) {
        if (!this.currentProvince || !cityName) return;
        const heritages = getHeritagesByCity(this.currentProvince, cityName);
        const filtered = this.filterHeritages(heritages);
        document.getElementById('result-count').textContent = filtered.length;
    }
    
    // ============================================
    // UI 辅助
    // ============================================
    
    showLoading() {
        document.getElementById('loading').classList.remove('hidden');
        this.isLoading = true;
    }
    
    hideLoading() {
        document.getElementById('loading').classList.add('hidden');
        this.isLoading = false;
    }
    
    showToast(message) {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
        }, 2500);
    }
    
    // ============================================
    // 右键菜单
    // ============================================
    
    showContextMenu(event, params) {
        const menu = document.getElementById('context-menu');
        const titleEl = document.getElementById('context-menu-title');
        const countEl = document.getElementById('context-menu-count');
        const listEl = document.getElementById('context-menu-list');
        
        // 获取区域名称和非遗数据
        let regionName, heritages;
        
        if (this.viewLevel === 'national') {
            const fullName = this.findProvinceFullName(params.name);
            regionName = fullName || params.name;
            heritages = getHeritagesByProvince(regionName);
        } else {
            const cityName = params.data?.fullName || params.name;
            const fullCityName = matchCityName(cityName, this.currentProvince) || cityName;
            regionName = fullCityName;
            heritages = getHeritagesByCity(this.currentProvince, fullCityName);
        }
        
        const filtered = this.filterHeritages(heritages);
        
        // 更新标题
        titleEl.textContent = regionName;
        countEl.textContent = `${filtered.length} 项`;
        
        // 渲染列表
        if (filtered.length === 0) {
            listEl.innerHTML = '<div class="context-menu-empty">暂无匹配非遗项目</div>';
        } else {
            listEl.innerHTML = filtered.slice(0, 15).map(h => `
                <div class="context-menu-item">
                    <span class="context-menu-item-icon"></span>
                    <span class="context-menu-item-text">${h.name}</span>
                    <span class="context-menu-item-type">${h.type}</span>
                </div>
            `).join('');
            
            if (filtered.length > 15) {
                listEl.innerHTML += `<div class="context-menu-empty">...还有 ${filtered.length - 15} 项</div>`;
            }
        }
        
        // 定位菜单
        const viewportW = window.innerWidth;
        const viewportH = window.innerHeight;
        const menuW = 300;
        const menuH = Math.min(400, 120 + filtered.length * 36);
        
        let left = event.clientX + 10;
        let top = event.clientY + 10;
        
        if (left + menuW > viewportW) {
            left = event.clientX - menuW - 10;
        }
        if (top + menuH > viewportH) {
            top = event.clientY - menuH - 10;
        }
        
        menu.style.left = `${Math.max(0, left)}px`;
        menu.style.top = `${Math.max(0, top)}px`;
        menu.classList.add('show');
    }
    
    hideContextMenu() {
        const menu = document.getElementById('context-menu');
        if (menu) {
            menu.classList.remove('show');
        }
    }
    
    // ============================================
    // 面板显示/隐藏切换
    // ============================================
    
    togglePanel() {
        const panel = document.getElementById('side-panel');
        const toggleBtn = document.getElementById('panel-toggle');
        const toggleIcon = document.getElementById('panel-toggle-icon');
        
        this.isPanelCollapsed = !this.isPanelCollapsed;
        
        if (this.isPanelCollapsed) {
            panel.classList.add('collapsed');
            toggleBtn.classList.add('collapsed');
            toggleBtn.title = '展开筛选面板';
        } else {
            panel.classList.remove('collapsed');
            toggleBtn.classList.remove('collapsed');
            toggleBtn.title = '收起筛选面板';
        }
        
        // 延迟触发 resize，等待过渡动画完成
        setTimeout(() => {
            if (this.chart) {
                this.chart.resize();
            }
        }, 360);
    }
}

// ============================================
// 启动应用
// ============================================

document.addEventListener('DOMContentLoaded', () => {
    window.ichApp = new ICHMapApp();
});
