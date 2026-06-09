// Wait for DOM content to load and fetch model data asynchronously
document.addEventListener("DOMContentLoaded", () => {
    const priceComparisonText = document.getElementById("priceComparisonText");
    if (priceComparisonText) {
        priceComparisonText.innerHTML = "Initializing intelligence engine...";
    }

    fetch('housing_model.json')
        .then(response => {
            if (!response.ok) {
                throw new Error("HTTP error " + response.status);
            }
            return response.json();
        })
        .then(data => {
            window.MODEL_DATA = data;
            initApp();
        })
        .catch(err => {
            console.error("Failed to load housing model data:", err);
            if (priceComparisonText) {
                priceComparisonText.innerHTML = "<span style='color:red;'>Failed to load market model data. Please refresh.</span>";
            }
        });

    function initApp() {
        console.log("Ames AI initialized. Model loaded successfully!");
        console.log("Model MAE:", MODEL_DATA.mae);

    // 2. DOM Elements
    const specsForm = document.getElementById("specsForm");
    const priceTicker = document.getElementById("priceTicker");
    const priceComparisonText = document.getElementById("priceComparisonText");
    const totalAreaDisplay = document.getElementById("val-total-area");
    const pricePerSqftDisplay = document.getElementById("val-price-per-sqft");
    const taxEstimateDisplay = document.getElementById("val-tax-estimate");
    const houseStyleBadge = document.getElementById("house-style-badge");
    const meterFillBar = document.getElementById("meter-fill-bar");
    const meterPositionLabel = document.getElementById("meter-position-label");

    // Dynamic Specifications Panel
    const uiSpecAge = document.getElementById("ui-spec-age");
    const uiSpecArea = document.getElementById("ui-spec-area");
    const uiSpecRooms = document.getElementById("ui-spec-rooms");
    const uiSpecLot = document.getElementById("ui-spec-lot");

    // Tab Links & Panes
    const tabLinks = document.querySelectorAll(".tab-link");
    const tabPanes = document.querySelectorAll(".tab-pane");

    // Inputs
    const sliders = ["LotArea", "YearBuilt", "1stFlrSF", "2ndFlrSF"];
    const counters = ["BedroomAbvGr", "FullBath", "TotRmsAbvGrd"];

    // 3. State Management
    let currentPrice = 0;
    let targetPrice = 0;
    let tickerAnimationId = null;

    // Get current specs object
    function getCurrentSpecs() {
        const specs = {};
        sliders.forEach(id => {
            specs[id] = parseFloat(document.getElementById(id).value);
        });
        counters.forEach(id => {
            specs[id] = parseFloat(document.getElementById(id).value);
        });
        return specs;
    }

    // 4. Random Forest Model Interpreter
    function predictSingleTree(node, featuresArray) {
        // If node has 'v' (value), it is a leaf
        if (node.v !== undefined) {
            return node.v;
        }
        // node.f: feature index, node.t: split threshold, node.l: left child, node.r: right child
        const val = featuresArray[node.f];
        if (val <= node.t) {
            return predictSingleTree(node.l, featuresArray);
        } else {
            return predictSingleTree(node.r, featuresArray);
        }
    }

    function predictPrice(specs) {
        // Order of features in train_and_export.py:
        // ['LotArea', 'YearBuilt', '1stFlrSF', '2ndFlrSF', 'FullBath', 'BedroomAbvGr', 'TotRmsAbvGrd']
        const featuresArray = [
            specs.LotArea,
            specs.YearBuilt,
            specs['1stFlrSF'],
            specs['2ndFlrSF'],
            specs.FullBath,
            specs.BedroomAbvGr,
            specs.TotRmsAbvGrd
        ];

        let forestSum = 0;
        const forest = MODEL_DATA.forest;
        for (let i = 0; i < forest.length; i++) {
            forestSum += predictSingleTree(forest[i], featuresArray);
        }
        return forestSum / forest.length;
    }

    // 5. Smooth Price Ticker Animation
    function animatePrice(newPrice) {
        targetPrice = Math.round(newPrice);
        if (tickerAnimationId) {
            cancelAnimationFrame(tickerAnimationId);
        }

        const duration = 400; // ms
        const startTime = performance.now();
        const startPrice = currentPrice;

        function update(now) {
            const elapsed = now - startTime;
            const progress = Math.min(elapsed / duration, 1);
            // Ease out cubic
            const easeProgress = 1 - Math.pow(1 - progress, 3);
            
            currentPrice = Math.round(startPrice + (targetPrice - startPrice) * easeProgress);
            priceTicker.innerText = currentPrice.toLocaleString();

            if (progress < 1) {
                tickerAnimationId = requestAnimationFrame(update);
            } else {
                currentPrice = targetPrice;
                priceTicker.innerText = currentPrice.toLocaleString();
            }
        }

        tickerAnimationId = requestAnimationFrame(update);
    }

    // 6. SVG House Customizer Drawing logic
    function updateHouseSVG(specs) {
        // Base layout dimensions
        const baseWidth = 800;
        const baseHeight = 450;
        const groundY = 365; // top of foundation

        // First floor width and position
        // Map 1stFlrSF (330 to 3200) to width (220 to 450 pixels)
        const f1AreaMin = MODEL_DATA.stats['1stFlrSF'].min;
        const f1AreaMax = MODEL_DATA.stats['1stFlrSF'].max;
        const f1Pct = (specs['1stFlrSF'] - f1AreaMin) / (f1AreaMax - f1AreaMin);
        const f1Width = 220 + f1Pct * 230;
        const f1Height = 110;
        const f1X = (baseWidth - f1Width) / 2;
        const f1Y = groundY - f1Height;

        // Ground Floor Wall
        const firstFloorWall = document.getElementById("first-floor-wall");
        firstFloorWall.setAttribute("x", f1X);
        firstFloorWall.setAttribute("y", f1Y);
        firstFloorWall.setAttribute("width", f1Width);
        firstFloorWall.setAttribute("height", f1Height);

        // Second floor width and position (if active)
        const secondFloorWall = document.getElementById("second-floor-wall");
        const hasSecondFloor = specs['2ndFlrSF'] > 0;
        let f2Width = 0;
        let f2Height = 100;
        let f2X = 0;
        let f2Y = f1Y - f2Height;

        if (hasSecondFloor) {
            // Map 2ndFlrSF (10 to 1800) to width (180 to 400 pixels)
            const f2AreaMin = 10;
            const f2AreaMax = MODEL_DATA.stats['2ndFlrSF'].max;
            const f2Pct = (specs['2ndFlrSF'] - f2AreaMin) / (f2AreaMax - f2AreaMin);
            const rawF2Width = 180 + f2Pct * 220;
            // Cap second floor width at first floor width
            f2Width = Math.min(rawF2Width, f1Width);
            f2X = (baseWidth - f2Width) / 2;
            f2Y = f1Y - f2Height;

            secondFloorWall.setAttribute("x", f2X);
            secondFloorWall.setAttribute("y", f2Y);
            secondFloorWall.setAttribute("width", f2Width);
            secondFloorWall.setAttribute("height", f2Height);
            secondFloorWall.setAttribute("opacity", "1");
        } else {
            secondFloorWall.setAttribute("opacity", "0");
        }

        // Roof
        const roof = document.getElementById("roof");
        let roofPoints = "";
        if (hasSecondFloor) {
            // Roof rests on 2nd floor
            const roofApexY = f2Y - 70;
            roofPoints = `${f2X - 15},${f2Y} ${f2X + f2Width + 15},${f2Y} ${baseWidth/2},${roofApexY}`;
        } else {
            // Roof rests on 1st floor
            const roofApexY = f1Y - 75;
            roofPoints = `${f1X - 15},${f1Y} ${f1X + f1Width + 15},${f1Y} ${baseWidth/2},${roofApexY}`;
        }
        roof.setAttribute("points", roofPoints);

        // Door (center of first floor)
        const doorGroup = document.getElementById("door-group");
        const doorWidth = 36;
        const doorHeight = 70;
        const doorX = (baseWidth - doorWidth) / 2;
        const doorY = groundY - doorHeight;
        doorGroup.setAttribute("transform", `translate(${doorX - 380}, ${doorY - 295})`);

        // Year Built Styling & Architectural Themes
        const skyBg = document.getElementById("sky-bg");
        const lawnBase = document.getElementById("lawn-base");
        const foundation = document.getElementById("foundation");
        const year = specs.YearBuilt;

        let houseTheme = "Modern Siding";
        if (year < 1950) {
            // Vintage Craftsman / Brick
            houseTheme = "Vintage Brick Cottage";
            skyBg.setAttribute("fill", "url(#skyGradVintage)");
            firstFloorWall.setAttribute("fill", "#a0522d"); // terracotta brick
            secondFloorWall.setAttribute("fill", "#cd853f"); // wood panel
            roof.setAttribute("fill", "#5c2c16"); // dark shingle
            lawnBase.setAttribute("fill", "#2f5c35"); // warm grass
            foundation.setAttribute("fill", "#718096"); // stone grey
            houseStyleBadge.className = "badge vintage";
        } else if (year < 1995) {
            // Mid Century Suburban
            houseTheme = "Mid-Century Suburban";
            skyBg.setAttribute("fill", "url(#skyGradMidCentury)");
            firstFloorWall.setAttribute("fill", "#3182ce"); // retro slate blue
            secondFloorWall.setAttribute("fill", "#cbd5e0"); // grey siding
            roof.setAttribute("fill", "#4a5568"); // gravel slate
            lawnBase.setAttribute("fill", "#276749"); // green grass
            foundation.setAttribute("fill", "#4a5568");
            houseStyleBadge.className = "badge retro";
        } else {
            // Ultra Modern
            houseTheme = "Contemporary Glasshouse";
            skyBg.setAttribute("fill", "url(#skyGradModern)");
            firstFloorWall.setAttribute("fill", "#1a202c"); // charcoal dark obsidian
            secondFloorWall.setAttribute("fill", "#2d3748"); // metal charcoal
            roof.setAttribute("fill", "#000000"); // black metal plate
            lawnBase.setAttribute("fill", "#1c4532"); // deep green
            foundation.setAttribute("fill", "#1a202c");
            houseStyleBadge.className = "badge modern";
        }
        houseStyleBadge.innerText = houseTheme;

        // Dynamic Windows Generation based on Bedroom count and floors
        const windowsGroup = document.getElementById("windows-group");
        windowsGroup.innerHTML = ""; // clear old windows

        const numBedrooms = Math.max(1, specs.BedroomAbvGr);
        const winWidth = 24;
        const winHeight = 36;

        // Determine window placement
        const windowsToPlace = [];
        
        if (hasSecondFloor) {
            // Place bedrooms upstairs, other specs downstairs
            // Let's divide them: e.g. 2/3 upstairs, remaining downstairs
            const upstairsCount = Math.ceil(numBedrooms * 0.7);
            const downstairsCount = numBedrooms - upstairsCount;

            // Upstairs positions
            for (let i = 0; i < upstairsCount; i++) {
                const step = f2Width / (upstairsCount + 1);
                windowsToPlace.push({
                    x: f2X + step * (i + 1) - winWidth / 2,
                    y: f2Y + 30
                });
            }
            // Downstairs positions (away from centered door)
            const sideLeft = f1X + (f1Width / 4);
            const sideRight = f1X + 3 * (f1Width / 4);
            if (downstairsCount >= 1) windowsToPlace.push({ x: sideLeft - winWidth/2, y: f1Y + 35 });
            if (downstairsCount >= 2) windowsToPlace.push({ x: sideRight - winWidth/2, y: f1Y + 35 });
        } else {
            // Single floor: Spread windows left and right of the centered door
            const leftCount = Math.ceil(numBedrooms / 2);
            const rightCount = numBedrooms - leftCount;

            // Left side
            const leftZoneWidth = (f1Width / 2) - 30; // space left of door
            for (let i = 0; i < leftCount; i++) {
                const step = leftZoneWidth / (leftCount + 1);
                windowsToPlace.push({
                    x: f1X + 15 + step * (i + 1) - winWidth / 2,
                    y: f1Y + 35
                });
            }
            // Right side
            const rightZoneWidth = (f1Width / 2) - 30;
            const rightZoneStart = (baseWidth / 2) + 20;
            for (let i = 0; i < rightCount; i++) {
                const step = rightZoneWidth / (rightCount + 1);
                windowsToPlace.push({
                    x: rightZoneStart + step * (i + 1) - winWidth / 2,
                    y: f1Y + 35
                });
            }
        }

        // Draw the window SVGs
        windowsToPlace.forEach(pos => {
            const winG = document.createElementNS("http://www.w3.org/2000/svg", "g");
            winG.setAttribute("class", "house-window");

            // Outer Frame
            const frame = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            frame.setAttribute("x", pos.x);
            frame.setAttribute("y", pos.y);
            frame.setAttribute("width", winWidth);
            frame.setAttribute("height", winHeight);
            frame.setAttribute("fill", "#edf2f7");
            frame.setAttribute("stroke", "#4a5568");
            frame.setAttribute("stroke-width", "2");
            frame.setAttribute("rx", "2");
            frame.setAttribute("ry", "2");

            // Glass Panes (glowing yellow)
            const glass = document.createElementNS("http://www.w3.org/2000/svg", "rect");
            glass.setAttribute("x", pos.x + 2);
            glass.setAttribute("y", pos.y + 2);
            glass.setAttribute("width", winWidth - 4);
            glass.setAttribute("height", winHeight - 4);
            glass.setAttribute("fill", "#ffefa0"); // yellow light
            glass.setAttribute("opacity", "0.75");
            
            // Window grids
            const gridH = document.createElementNS("http://www.w3.org/2000/svg", "line");
            gridH.setAttribute("x1", pos.x);
            gridH.setAttribute("y1", pos.y + winHeight / 2);
            gridH.setAttribute("x2", pos.x + winWidth);
            gridH.setAttribute("y2", pos.y + winHeight / 2);
            gridH.setAttribute("stroke", "#4a5568");
            gridH.setAttribute("stroke-width", "1.5");

            const gridV = document.createElementNS("http://www.w3.org/2000/svg", "line");
            gridV.setAttribute("x1", pos.x + winWidth / 2);
            gridV.setAttribute("y1", pos.y);
            gridV.setAttribute("x2", pos.x + winWidth / 2);
            gridV.setAttribute("y2", pos.y + winHeight);
            gridV.setAttribute("stroke", "#4a5568");
            gridV.setAttribute("stroke-width", "1.5");

            winG.appendChild(frame);
            winG.appendChild(glass);
            winG.appendChild(gridH);
            winG.appendChild(gridV);
            windowsGroup.appendChild(winG);
        });

        // Foundation adjusts width to match first floor
        foundation.setAttribute("x", f1X - 10);
        foundation.setAttribute("width", f1Width + 20);

        // Adjust tree position relative to house
        const tree = document.getElementById("tree");
        tree.setAttribute("transform", `translate(${Math.max(-20, f1X - 160)}, 0)`);
    }

    // 7. Render SVG Scatter Plot (Ames Market Analysis)
    function drawScatterPlot(specs, userPrice) {
        const svg = document.getElementById("scatter-svg");
        svg.innerHTML = ""; // clear old contents

        const width = 600;
        const height = 320;
        const paddingLeft = 60;
        const paddingRight = 30;
        const paddingTop = 30;
        const paddingBottom = 45;

        // Data ranges
        const xMin = 330;
        const xMax = 5000;
        const yMin = 30000;
        const yMax = 750000;

        // Map data values to SVG coordinates
        function getX(val) {
            return paddingLeft + ((val - xMin) / (xMax - xMin)) * (width - paddingLeft - paddingRight);
        }

        function getY(val) {
            return (height - paddingBottom) - ((val - yMin) / (yMax - yMin)) * (height - paddingTop - paddingBottom);
        }

        // Draw Grid Lines (Horizontal & Vertical)
        const gridXValues = [1000, 2000, 3000, 4000, 5000];
        gridXValues.forEach(xVal => {
            const x = getX(xVal);
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", x);
            line.setAttribute("y1", paddingTop);
            line.setAttribute("x2", x);
            line.setAttribute("y2", height - paddingBottom);
            line.setAttribute("class", "grid-line");
            svg.appendChild(line);

            // X Axis label
            const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
            label.setAttribute("x", x);
            label.setAttribute("y", height - paddingBottom + 18);
            label.setAttribute("class", "axis-label");
            label.setAttribute("text-anchor", "middle");
            label.textContent = `${(xVal).toLocaleString()} SF`;
            svg.appendChild(label);
        });

        const gridYValues = [100000, 300000, 500000, 700000];
        gridYValues.forEach(yVal => {
            const y = getY(yVal);
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", paddingLeft);
            line.setAttribute("y1", y);
            line.setAttribute("x2", width - paddingRight);
            line.setAttribute("y2", y);
            line.setAttribute("class", "grid-line");
            svg.appendChild(line);

            // Y Axis label
            const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
            label.setAttribute("x", paddingLeft - 10);
            label.setAttribute("y", y + 3);
            label.setAttribute("class", "axis-label");
            label.setAttribute("text-anchor", "end");
            label.textContent = `$${(yVal/1000)}k`;
            svg.appendChild(label);
        });

        // Axes titles
        const yTitle = document.createElementNS("http://www.w3.org/2000/svg", "text");
        yTitle.setAttribute("x", 15);
        yTitle.setAttribute("y", height/2);
        yTitle.setAttribute("class", "axis-label");
        yTitle.setAttribute("text-anchor", "middle");
        yTitle.setAttribute("transform", `rotate(-90 15 ${height/2})`);
        yTitle.textContent = "Market Sale Price (USD)";
        svg.appendChild(yTitle);

        const xTitle = document.createElementNS("http://www.w3.org/2000/svg", "text");
        xTitle.setAttribute("x", paddingLeft + (width - paddingLeft - paddingRight)/2);
        xTitle.setAttribute("y", height - 8);
        xTitle.setAttribute("class", "axis-label");
        xTitle.setAttribute("text-anchor", "middle");
        xTitle.textContent = "Total Finished Living Area (1st + 2nd Floor Sq Ft)";
        svg.appendChild(xTitle);

        // Draw Axes lines
        const xAxis = document.createElementNS("http://www.w3.org/2000/svg", "line");
        xAxis.setAttribute("x1", paddingLeft);
        xAxis.setAttribute("y1", height - paddingBottom);
        xAxis.setAttribute("x2", width - paddingRight);
        xAxis.setAttribute("y2", height - paddingBottom);
        xAxis.setAttribute("class", "axis-line");
        svg.appendChild(xAxis);

        const yAxis = document.createElementNS("http://www.w3.org/2000/svg", "line");
        yAxis.setAttribute("x1", paddingLeft);
        yAxis.setAttribute("y1", paddingTop);
        yAxis.setAttribute("x2", paddingLeft);
        yAxis.setAttribute("y2", height - paddingBottom);
        yAxis.setAttribute("class", "axis-line");
        svg.appendChild(yAxis);

        // Draw Market Scatter Points
        const points = MODEL_DATA.scatter;
        points.forEach(pt => {
            const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circle.setAttribute("cx", getX(pt.GrLivArea));
            circle.setAttribute("cy", getY(pt.SalePrice));
            circle.setAttribute("r", "4");
            circle.setAttribute("class", "scatter-dot");

            // Simple SVG tooltip capability
            const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
            title.textContent = `Area: ${pt.GrLivArea} sq ft\nPrice: $${pt.SalePrice.toLocaleString()}`;
            circle.appendChild(title);
            
            svg.appendChild(circle);
        });

        // Draw User Pulse Dot & Ring (Real-time highlighted item)
        const userArea = specs['1stFlrSF'] + specs['2ndFlrSF'];
        const userCx = getX(userArea);
        const userCy = getY(userPrice);

        // Pulsing outer ring
        const pulseRing = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        pulseRing.setAttribute("cx", userCx);
        pulseRing.setAttribute("cy", userCy);
        pulseRing.setAttribute("r", "10");
        pulseRing.setAttribute("class", "pulse-ring");
        svg.appendChild(pulseRing);

        // Main core dot
        const userDot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        userDot.setAttribute("cx", userCx);
        userDot.setAttribute("cy", userCy);
        userDot.setAttribute("r", "7");
        userDot.setAttribute("class", "user-pulse-dot");

        const userTitle = document.createElementNS("http://www.w3.org/2000/svg", "title");
        userTitle.textContent = `YOUR DESIGN\nTotal Area: ${userArea} sq ft\nEst. Value: $${Math.round(userPrice).toLocaleString()}`;
        userDot.appendChild(userTitle);

        svg.appendChild(userDot);
    }

    // 8. Render Feature Importances Chart
    function drawFeatureImportance() {
        const container = document.getElementById("importance-bars");
        container.innerHTML = ""; // clear

        // Clean label formatting mapping
        const labelsMap = {
            "LotArea": "Lot Size (LotArea)",
            "YearBuilt": "Construction Year (YearBuilt)",
            "1stFlrSF": "First Floor size (1stFlrSF)",
            "2ndFlrSF": "Second Floor size (2ndFlrSF)",
            "FullBath": "Baths Count (FullBath)",
            "BedroomAbvGr": "Bedrooms (BedroomAbvGr)",
            "TotRmsAbvGrd": "Total Rooms (TotRmsAbvGrd)"
        };

        const rawImportances = MODEL_DATA.importances;
        // Sort features by importance decreasing
        const sorted = Object.entries(rawImportances).sort((a, b) => b[1] - a[1]);

        sorted.forEach(([feat, weight]) => {
            const weightPct = (weight * 100).toFixed(1);
            
            const row = document.createElement("div");
            row.setAttribute("class", "importance-row");

            const labelRow = document.createElement("div");
            labelRow.setAttribute("class", "importance-label-row");

            const nameSpan = document.createElement("span");
            nameSpan.setAttribute("class", "importance-name");
            nameSpan.textContent = labelsMap[feat] || feat;

            const pctSpan = document.createElement("span");
            pctSpan.setAttribute("class", "importance-pct");
            pctSpan.textContent = `${weightPct}%`;

            labelRow.appendChild(nameSpan);
            labelRow.appendChild(pctSpan);

            const barBg = document.createElement("div");
            barBg.setAttribute("class", "importance-bar-bg");

            const barFill = document.createElement("div");
            barFill.setAttribute("class", "importance-bar-fill");
            
            barBg.appendChild(barFill);
            row.appendChild(labelRow);
            row.appendChild(barBg);
            container.appendChild(row);

            // Animate fill width on page layout completion
            setTimeout(() => {
                barFill.style.width = `${weightPct}%`;
            }, 100);
        });
    }

    // 9. Update UI & Run Prediction
    function updateDashboard() {
        const specs = getCurrentSpecs();

        // Perform prediction
        const estPrice = predictPrice(specs);

        // Trigger smooth price countdown/up animations
        animatePrice(estPrice);

        // Update secondary values
        const totalArea = specs['1stFlrSF'] + specs['2ndFlrSF'];
        totalAreaDisplay.innerText = totalArea.toLocaleString();
        
        const pricePerSqft = Math.round(estPrice / totalArea);
        pricePerSqftDisplay.innerText = pricePerSqft.toLocaleString();
        
        const annualTax = Math.round(estPrice * 0.012); // standard 1.2% tax
        taxEstimateDisplay.innerText = annualTax.toLocaleString();

        // Comparison text relative to median
        const medianPrice = MODEL_DATA.stats['SalePrice'].median;
        const diff = estPrice - medianPrice;
        const diffPct = Math.abs((diff / medianPrice) * 100).toFixed(0);
        
        if (diff > 0) {
            priceComparisonText.innerHTML = `This home is valued at <strong>${diffPct}% above</strong> the Ames market median ($${Math.round(medianPrice).toLocaleString()}).`;
        } else {
            priceComparisonText.innerHTML = `This home is valued at <strong>${diffPct}% below</strong> the Ames market median ($${Math.round(medianPrice).toLocaleString()}).`;
        }

        // Detailed Specifications review panel text
        const age = new Date().getFullYear() - specs.YearBuilt;
        uiSpecAge.textContent = `Built in ${specs.YearBuilt} (${age} years old)`;
        uiSpecArea.textContent = `${totalArea.toLocaleString()} sq ft across ${specs['2ndFlrSF'] > 0 ? '2' : '1'} floors`;
        uiSpecRooms.textContent = `${specs.TotRmsAbvGrd} rooms, ${specs.BedroomAbvGr} bedrooms, ${specs.FullBath} baths`;
        uiSpecLot.textContent = `Lot size is ${specs.LotArea.toLocaleString()} sq ft`;

        // Update Position Slider Meter
        const priceMin = MODEL_DATA.stats['SalePrice'].min;
        const priceMax = 450000; // Cap visual max at $450k for better slider resolution
        const meterPct = Math.min(100, Math.max(0, ((estPrice - priceMin) / (priceMax - priceMin)) * 100));
        meterFillBar.style.width = `${meterPct}%`;

        // Position description label
        let posLabel = "Standard Home";
        if (estPrice < 130000) posLabel = "Affordable Housing";
        else if (estPrice < 190000) posLabel = "Average Price Class";
        else if (estPrice < 280000) posLabel = "Premium Estate";
        else posLabel = "Luxury Class Property";
        meterPositionLabel.textContent = posLabel;

        // Update House Visualizer SVG
        updateHouseSVG(specs);

        // Update Analytics Scatter Plot
        drawScatterPlot(specs, estPrice);
    }

    // 10. Forms and Buttons Event Listeners
    // Sliders input listening
    sliders.forEach(id => {
        const el = document.getElementById(id);
        const display = document.getElementById(`val-${id}`);
        
        // Sync initial text label
        display.innerText = parseFloat(el.value).toLocaleString();

        el.addEventListener("input", (e) => {
            display.innerText = parseFloat(e.target.value).toLocaleString();
            updateDashboard();
        });
    });

    // Counters configuration
    counters.forEach(id => {
        const el = document.getElementById(id);
        const display = document.getElementById(`val-${id}`);
        const decBtn = document.getElementById(`dec-${id}`);
        const incBtn = document.getElementById(`inc-${id}`);

        // Set initial label
        display.innerText = el.value;

        // Minus click
        decBtn.addEventListener("click", () => {
            const min = parseFloat(el.getAttribute("min"));
            let val = parseFloat(el.value);
            if (val > min) {
                val--;
                el.value = val;
                display.innerText = val;
                
                // Specific logic: TotRmsAbvGrd must always be >= BedroomAbvGr + FullBath + 1
                if (id === "TotRmsAbvGrd") {
                    const bedrooms = parseFloat(document.getElementById("BedroomAbvGr").value);
                    if (val < bedrooms + 1) {
                        el.value = bedrooms + 1;
                        display.innerText = bedrooms + 1;
                    }
                }
                updateDashboard();
            }
        });

        // Plus click
        incBtn.addEventListener("click", () => {
            const max = parseFloat(el.getAttribute("max"));
            let val = parseFloat(el.value);
            if (val < max) {
                val++;
                el.value = val;
                display.innerText = val;

                // Specific logical checks:
                // If bedrooms increases, ensure TotRmsAbvGrd is at least BedroomAbvGr + 1
                if (id === "BedroomAbvGr") {
                    const rmsEl = document.getElementById("TotRmsAbvGrd");
                    let rms = parseFloat(rmsEl.value);
                    if (rms < val + 1) {
                        rmsEl.value = val + 1;
                        document.getElementById("val-TotRmsAbvGrd").innerText = val + 1;
                    }
                }
                updateDashboard();
            }
        });
    });

    // Tab buttons functionality
    tabLinks.forEach(link => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const targetTab = link.getAttribute("data-tab");

            // Reset active links and panes
            tabLinks.forEach(l => l.classList.remove("active"));
            tabPanes.forEach(pane => pane.classList.remove("active"));

            // Set current active
            link.classList.add("active");
            document.getElementById(targetTab).classList.add("active");

            // Redraw charts if switching to analytics tab
            if (targetTab === "tab-analytics") {
                const specs = getCurrentSpecs();
                drawScatterPlot(specs, predictPrice(specs));
            }
        });
    });

        // 11. Initial Startup Call
        updateDashboard();
        drawFeatureImportance();
    }
});
