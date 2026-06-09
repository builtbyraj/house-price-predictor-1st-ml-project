import os
import json
import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error

def main():
    print("=========================================")
    print("Running train_and_export.py")
    print("=========================================")

    # 1. Load data from reliable GitHub raw URLs (fallback to OpenML if needed)
    print("1. Loading Ames Housing dataset...")
    df = None
    urls = [
        "https://raw.githubusercontent.com/dalwindr/Predicting-House-Prices/master/train.csv",
        "https://raw.githubusercontent.com/Lavanya-G/Kaggle-House-Prices/master/train.csv",
        "https://raw.githubusercontent.com/pankaj-bhatt/Kaggle-House-Prices/master/train.csv"
    ]
    for url in urls:
        try:
            print(f"Trying url: {url}")
            df = pd.read_csv(url)
            print("Successfully loaded CSV from GitHub!")
            break
        except Exception as e:
            print(f"Failed loading from {url}: {e}")

    if df is None:
        try:
            print("Trying sklearn fetch_openml...")
            from sklearn.datasets import fetch_openml
            housing = fetch_openml(name="house_prices", as_frame=True, parser="auto")
            df = housing.frame
            # Check if SalePrice is named SalePrice or something else
            if 'SalePrice' not in df.columns and 'saleprice' in df.columns:
                df = df.rename(columns={'saleprice': 'SalePrice'})
        except Exception as e:
            print(f"fetch_openml failed: {e}")

    if df is None:
        raise RuntimeError("Could not load the dataset from any source.")

    # 2. Select columns
    features = ['LotArea', 'YearBuilt', '1stFlrSF', '2ndFlrSF', 'FullBath', 'BedroomAbvGr', 'TotRmsAbvGrd']
    target = 'SalePrice'

    print(f"Selected features: {features}")
    print(f"Selected target: {target}")

    # Drop rows with missing values in target or features
    df_clean = df.dropna(subset=features + [target])
    print(f"Cleaned dataset rows: {len(df_clean)} / {len(df)}")

    X = df_clean[features]
    y = df_clean[target]

    # 3. Train/Test Split & Model Optimization
    print("2. Splitting data and training RandomForest model...")
    train_X, val_X, train_y, val_y = train_test_split(X, y, random_state=1, test_size=0.2)

    # Let's try some hyperparameters to get a compact model size while maintaining a low MAE
    # We prune the model to prevent massive JSON files. 
    # n_estimators=50, max_depth=10, min_samples_leaf=2 provides a great balance.
    rf_model = RandomForestRegressor(n_estimators=50, max_depth=10, min_samples_leaf=2, random_state=1)
    rf_model.fit(train_X, train_y)

    val_preds = rf_model.predict(val_X)
    val_mae = mean_absolute_error(val_preds, val_y)
    print(f"Validation MAE: ${val_mae:,.2f}")

    # Train on full dataset
    print("Training on full dataset...")
    rf_model_full = RandomForestRegressor(n_estimators=50, max_depth=10, min_samples_leaf=2, random_state=1)
    rf_model_full.fit(X, y)

    # 4. Extract Feature Stats for UI Slider Ranges and Defaults
    print("3. Generating dataset statistics...")
    stats = {}
    for col in features:
        col_series = X[col]
        stats[col] = {
            "min": float(col_series.min()),
            "max": float(col_series.max()),
            "mean": float(col_series.mean()),
            "median": float(col_series.median()),
            "std": float(col_series.std()),
            "q25": float(col_series.quantile(0.25)),
            "q75": float(col_series.quantile(0.75))
        }
    
    # Calculate target variable statistics
    stats[target] = {
        "min": float(y.min()),
        "max": float(y.max()),
        "mean": float(y.mean()),
        "median": float(y.median()),
        "std": float(y.std()),
        "q25": float(y.quantile(0.25)),
        "q75": float(y.quantile(0.75))
    }

    # 5. Extract Downsampled Points for UI Scatter Plot
    # We plot GrLivArea (1stFlrSF + 2ndFlrSF) vs SalePrice
    print("4. Extracting downsampled points for scatter plot...")
    df_plot = pd.DataFrame({
        "GrLivArea": X["1stFlrSF"] + X["2ndFlrSF"],
        "SalePrice": y
    })
    # Sample about 300 points to keep payload small
    sample_size = min(300, len(df_plot))
    df_sampled = df_plot.sample(n=sample_size, random_state=1).sort_values("GrLivArea")
    scatter_points = df_sampled.to_dict(orient="records")

    # 6. Extract Feature Importances
    importances = rf_model_full.feature_importances_
    feature_importances = {feat: float(imp) for feat, imp in zip(features, importances)}
    print(f"Feature Importances: {feature_importances}")

    # 7. Serialize RandomForest Regressor
    print("5. Exporting model trees structure...")
    def serialize_tree_node(tree, node_id=0):
        # Check if it's a leaf node
        if tree.children_left[node_id] == -1: # -1 indicates leaf in scikit-learn
            return {
                "v": float(tree.value[node_id][0][0]) # leaf node value (prediction)
            }
        else:
            return {
                "f": int(tree.feature[node_id]), # feature index
                "t": float(tree.threshold[node_id]), # split threshold
                "l": serialize_tree_node(tree, tree.children_left[node_id]), # left child node
                "r": serialize_tree_node(tree, tree.children_right[node_id]) # right child node
            }

    forest_serialized = []
    for estimator in rf_model_full.estimators_:
        forest_serialized.append(serialize_tree_node(estimator.tree_))

    # 8. Save all to JSON
    output_payload = {
        "features": features,
        "forest": forest_serialized,
        "stats": stats,
        "scatter": scatter_points,
        "importances": feature_importances,
        "mae": float(val_mae)
    }

    output_path = "housing_model.json"
    with open(output_path, "w") as f:
        json.dump(output_payload, f, indent=2)

    js_path = "model_data.js"
    with open(js_path, "w") as f:
        f.write(f"const MODEL_DATA = {json.dumps(output_payload, indent=2)};")

    print(f"Successfully saved model and stats to {output_path} and {js_path}!")
    print(f"JSON size: {os.path.getsize(output_path) / 1024:.2f} KB")
    print(f"JS size: {os.path.getsize(js_path) / 1024:.2f} KB")
    print("=========================================")

if __name__ == "__main__":
    main()
