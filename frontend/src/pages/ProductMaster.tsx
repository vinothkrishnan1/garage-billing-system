import React, { useState } from 'react';
import { fetchProductsPage, createProduct, updateProduct, deleteProduct, fetchProductModelPrices, updateModelProductPrice } from '../services/api';
import { PaginationBar } from '../components/PaginationBar';
import { usePagedList } from '../hooks/usePagedList';
import { Product, ModelProductPrice } from '../types';
import { Plus, Search, Edit, Trash2, Package, X, AlertCircle, Tag, Check } from 'lucide-react';

export const ProductMaster: React.FC = () => {
  const {
    items: products,
    loading,
    loadError,
    search,
    setSearch,
    page,
    pageSize,
    total,
    totalPages,
    goToPage,
    changePageSize,
    reload
  } = usePagedList<Product>(
    ({ search, page, pageSize }) => fetchProductsPage(search, page, pageSize),
    'Could not load products. The server may be waking up or unreachable. Please retry in a moment.'
  );

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [stockQty, setStockQty] = useState<number | ''>(0);
  const [sellingPrice, setSellingPrice] = useState<number | ''>(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  // Model Prices Breakdown Modal State
  const [modelPricesProduct, setModelPricesProduct] = useState<Product | null>(null);
  const [modelPricesList, setModelPricesList] = useState<ModelProductPrice[]>([]);
  const [loadingModelPrices, setLoadingModelPrices] = useState(false);
  const [modelPriceEditMap, setModelPriceEditMap] = useState<{ [key: number]: number }>({});
  const [savedModelPriceId, setSavedModelPriceId] = useState<number | null>(null);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
  };

  const handleOpenAddModal = () => {
    setEditingProduct(null);
    setName('');
    setStockQty(100);
    setSellingPrice(0);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setName(prod.name);
    setStockQty(prod.stock_qty);
    setSellingPrice(prod.selling_price);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenModelPrices = async (prod: Product) => {
    try {
      setModelPricesProduct(prod);
      setLoadingModelPrices(true);
      const list = await fetchProductModelPrices(prod.id);
      setModelPricesList(list);
      const initialMap: { [key: number]: number } = {};
      list.forEach((item) => {
        initialMap[item.vehicle_model_id] = item.price;
      });
      setModelPriceEditMap(initialMap);
    } catch (err) {
      console.error('Error fetching model prices:', err);
    } finally {
      setLoadingModelPrices(false);
    }
  };

  const handleSaveSingleModelPrice = async (vehicleModelId: number) => {
    if (!modelPricesProduct) return;
    const priceVal = modelPriceEditMap[vehicleModelId];
    if (priceVal === undefined || isNaN(priceVal) || priceVal < 0) return;

    try {
      await updateModelProductPrice(modelPricesProduct.id, vehicleModelId, priceVal);
      setSavedModelPriceId(vehicleModelId);
      setTimeout(() => setSavedModelPriceId(null), 1500);

      // Refresh list
      const refreshed = await fetchProductModelPrices(modelPricesProduct.id);
      setModelPricesList(refreshed);
    } catch (err) {
      alert('Failed to update model price');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || name.trim() === '') {
      setErrorMsg('Product Name is required');
      return;
    }

    try {
      setErrorMsg('');
      const payload = {
        name: name.trim().toUpperCase(),
        stock_qty: Number(stockQty) || 0,
        selling_price: Number(sellingPrice) || 0
      };

      if (editingProduct) {
        await updateProduct(editingProduct.id, payload);
      } else {
        await createProduct(payload);
      }

      setIsModalOpen(false);
      reload();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Failed to save product');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteProduct(id);
      setDeleteConfirmId(null);
      await reload(products.length === 1);
    } catch (err) {
      alert('Failed to delete product');
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-600" />
            <span>Product Master Inventory</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage spare parts, oils, labor charges, and prices. New products typed during billing auto-save here.
          </p>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center justify-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors shadow-sm w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder="Search product name..."
            className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
          />
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        </div>

        <span className="text-xs font-semibold text-slate-500">
          Total Products: {total}
        </span>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          loading={loading}
          itemLabel="products"
          onPageChange={goToPage}
          onPageSizeChange={changePageSize}
        />
        <div className="overflow-x-auto">
          <table className="responsive-table w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
              <tr>
                <th className="px-6 py-3">S.No</th>
                <th className="px-6 py-3">Product Name</th>
                <th className="px-6 py-3 text-center">Stock Qty</th>
                <th className="px-6 py-3 text-right">Selling Price (₹)</th>
                <th className="px-6 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">Loading products master...</td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-red-500">{loadError}</td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-400">No products found.</td>
                </tr>
              ) : (
                products.map((prod, idx) => (
                  <tr key={prod.id} className="hover:bg-slate-50 transition-colors">
                    <td data-label="S.No" className="px-6 py-4 font-bold text-slate-400">{(page - 1) * pageSize + idx + 1}</td>
                    <td data-label="Product Name" className="px-6 py-4 font-bold text-slate-900 uppercase">{prod.name}</td>
                    <td data-label="Stock Qty" className="px-6 py-4 text-center">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200">
                        {prod.stock_qty}
                      </span>
                    </td>
                    <td data-label="Selling Price (₹)" className="px-6 py-4 text-right font-extrabold text-indigo-950">
                      ₹ {prod.selling_price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td data-label="Actions" className="px-6 py-4 text-center">
                      <div className="flex items-center justify-center space-x-2">
                        <button
                          onClick={() => handleOpenModelPrices(prod)}
                          className="flex items-center space-x-1 px-2 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 transition-colors"
                          title="Manage Vehicle Model Prices"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          <span>Model Prices</span>
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(prod)}
                          className="p-1.5 text-amber-600 hover:text-amber-900 hover:bg-amber-50 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(prod.id)}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit/Add Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-md w-full border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-5 h-5 text-indigo-600" />
                <span>{editingProduct ? 'Edit Product' : 'Add New Product'}</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mt-4 bg-rose-50 border border-rose-200 text-rose-700 px-3 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. BRAKE PADS"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500 uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Stock Qty</label>
                <input
                  type="number"
                  min="0"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Global Selling Price (₹) *</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="0.00"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Model-Specific Prices Breakdown Modal */}
      {modelPricesProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-2xl w-full border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Tag className="w-5 h-5 text-indigo-600" />
                  <span>Vehicle Model Prices for {modelPricesProduct.name}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Default Global Price: <span className="font-bold text-slate-800">₹ {modelPricesProduct.selling_price}</span>. Customize prices per vehicle model below.
                </p>
              </div>
              <button
                onClick={() => setModelPricesProduct(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 py-4 space-y-3">
              {loadingModelPrices ? (
                <div className="text-center py-8 text-slate-400 text-sm">Loading vehicle model prices...</div>
              ) : modelPricesList.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">No vehicle models registered yet.</div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                  {modelPricesList.map((item) => {
                    const isSaved = savedModelPriceId === item.vehicle_model_id;
                    return (
                      <div key={item.vehicle_model_id} className="p-3 bg-white hover:bg-slate-50/80 flex items-center justify-between gap-4 transition-colors">
                        <div>
                          <span className="font-bold text-slate-900 text-sm block">{item.vehicle_model_name}</span>
                          <span className="text-[11px] text-slate-400">
                            {item.is_custom_price ? '★ Custom Model Price' : 'Default Global Fallback'}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2">
                          <div className="relative w-32">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">₹</span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={modelPriceEditMap[item.vehicle_model_id] !== undefined ? modelPriceEditMap[item.vehicle_model_id] : item.price}
                              onChange={(e) =>
                                setModelPriceEditMap({
                                  ...modelPriceEditMap,
                                  [item.vehicle_model_id]: e.target.value === '' ? 0 : Number(e.target.value)
                                })
                              }
                              className="w-full pl-7 pr-2 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                          <button
                            onClick={() => handleSaveSingleModelPrice(item.vehicle_model_id)}
                            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center space-x-1 ${
                              isSaved
                                ? 'bg-emerald-600 text-white'
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm'
                            }`}
                          >
                            {isSaved ? <Check className="w-3.5 h-3.5" /> : null}
                            <span>{isSaved ? 'Saved' : 'Save'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setModelPricesProduct(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl p-6 max-w-md w-full border border-slate-200">
            <h3 className="text-lg font-bold text-slate-900">Delete Product Record</h3>
            <p className="text-sm text-slate-600 mt-2">
              Are you sure you want to remove this product from the master catalog?
            </p>
            <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-3 mt-6">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                className="w-full sm:w-auto px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
              >
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
