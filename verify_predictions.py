import json
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

def predict_single_tree_js_style(node, sample):
    if "v" in node:
        return node["v"]
    # node["f"] is feature index, node["t"] is split threshold
    val = sample[node["f"]]
    if val <= node["t"]:
        return predict_single_tree_js_style(node["l"], sample)
    else:
        return predict_single_tree_js_style(node["r"], sample)

def predict_forest_js_style(forest, sample):
    preds = [predict_single_tree_js_style(tree, sample) for tree in forest]
    return sum(preds) / len(forest)

def main():
    print("=========================================")
    print("Running verify_predictions.py")
    print("=========================================")

    # 1. Load data and features
    features = ['LotArea', 'YearBuilt', '1stFlrSF', '2ndFlrSF', 'FullBath', 'BedroomAbvGr', 'TotRmsAbvGrd']
    target = 'SalePrice'

    print("Loading data...")
    # Load dataset
    df = None
    urls = [
        "https://raw.githubusercontent.com/dalwindr/Predicting-House-Prices/master/train.csv",
        "https://raw.githubusercontent.com/Lavanya-G/Kaggle-House-Prices/master/train.csv",
        "https://raw.githubusercontent.com/pankaj-bhatt/Kaggle-House-Prices/master/train.csv"
    ]
    for url in urls:
        try:
            df = pd.read_csv(url)
            break
        except Exception:
            pass

    if df is None:
        from sklearn.datasets import fetch_openml
        housing = fetch_openml(name="house_prices", as_frame=True, parser="auto")
        df = housing.frame
        if 'SalePrice' not in df.columns and 'saleprice' in df.columns:
            df = df.rename(columns={'saleprice': 'SalePrice'})

    df_clean = df.dropna(subset=features + [target])
    X = df_clean[features].values
    y = df_clean[target].values

    # 2. Load exported model JSON
    print("Loading exported JSON model...")
    with open("housing_model.json", "r") as f:
        model_payload = json.load(f)

    forest_serialized = model_payload["forest"]

    # 3. Fit sklearn model to replicate training
    print("Fitting sklearn RandomForestRegressor for comparison...")
    rf_model_full = RandomForestRegressor(n_estimators=50, max_depth=10, min_samples_leaf=2, random_state=1)
    rf_model_full.fit(X, y)

    # 4. Compare predictions on 100 test samples
    print("Comparing predictions for 100 samples...")
    np.random.seed(42)
    sample_indices = np.random.choice(len(X), size=100, replace=False)

    all_match = True
    max_diff = 0.0

    for idx in sample_indices:
        sample = X[idx]
        actual_price = y[idx]
        
        # Sklearn prediction
        sklearn_pred = rf_model_full.predict([sample])[0]
        
        # JS style prediction
        js_style_pred = predict_forest_js_style(forest_serialized, sample)
        
        diff = abs(sklearn_pred - js_style_pred)
        if diff > max_diff:
            max_diff = diff

        if diff > 1e-7: # Floating point margin
            print(f"Mismatch at index {idx}: Sklearn={sklearn_pred:.5f}, JS-Style={js_style_pred:.5f}, Diff={diff:.5f}")
            all_match = False

    print("=========================================")
    if all_match:
        print(f"SUCCESS! All 100 predictions matched perfectly. Max difference: {max_diff:.10f}")
    else:
        print("FAILURE: There are mismatches in the predictions.")
    print("=========================================")

if __name__ == "__main__":
    main()
