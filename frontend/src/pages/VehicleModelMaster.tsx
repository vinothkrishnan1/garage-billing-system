import React, { useState } from 'react';
import { fetchVehicleModelsPage, createVehicleModel, updateVehicleModel, deleteVehicleModel, fetchVehicleModelProducts, bulkUpdateVehicleModelProducts } from '../services/api';
import { PaginationBar } from '../components/PaginationBar';
import { usePagedList } from '../hooks/usePagedList';
import { VehicleModel } from '../types';
import { Plus, Search, Edit, Trash2, Car, X, AlertCircle, Tag, Check, Save } from 'lucide-react';

export const VehicleModelMaster: React.FC = () => {
  const {
    items: vehicleModels,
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
  } = usePagedList<VehicleModel>(
    ({ search, page, pageSize }) => fetchVehicleModelsPage(search, page, pageSize),
    'Could not load vehicle models. The server may be waking up or unreachable. Please retry in a moment.'
  );

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<VehicleModel | null>(null);
  const [name, setName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  // Model Product Pricing Modal State
  const [pricingModalModel, setPricingModalModel] = useState<VehicleModel | null>(null);
  const [modelProductsList, setModelProductsList] = useState<any[]>([]);
  const [loadingPricing, setLoadingPricing] = useState(false);
  const [priceMap, setPriceMap] = useState<{ [key: number]: number }>({});
  const [pricingSuccessMsg, setPricingSuccessMsg] = useState('');

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
  };

  const handleOpenAddModal = () => {
    setEditingModel(null);
    setName('');
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (model: VehicleModel) => {
    setEditingModel(model);
    setName(model.name);
    setErrorMsg('');
    setIsModalOpen(true);
  };

  const handleOpenPricingModal = async (model: VehicleModel) => {
    try {
      setPricingModalModel(model);
      setLoadingPricing(true);
      setPricingSuccessMsg('');
      const data = await fetchVehicleModelProducts(model.id);
      setModelProductsList(data.products || []);
      const map: { [key: number]: number } = {};
      (data.products || []).forEach((p: any) => {
        map[p.product_id] = p.price;
      });
      setPriceMap(map);
    } catch (err) {
      console.error('Error fetching model products:', err);
    } finally {
      setLoadingPricing(false);
    }
  };

  const handleSaveBulkPrices = async () => {
    if (!pricingModalModel) return;
    try {
      const pricesPayload = Object.entries(priceMap).map(([prodId, val]) => ({
        product_id: Number(prodId),
        price: Number(val) || 0
      }));

      await bulkUpdateVehicleModelProducts(pricingModalModel.id, pricesPayload);
      setPricingSuccessMsg('All prices saved successfully!');
      setTimeout(() => setPricingSuccessMsg(''), 2500);

      // Refresh products list
      const data = await fetchVehicleModelProducts(pricingModalModel.id);
      setModelProductsList(data.products || []);
    } catch (err) {
      alert('Failed to save product prices');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || name.trim() === '') {
      setErrorMsg('Vehicle Model Name is required');
      return;
    }

    try {
      setErrorMsg('');
      const cleanName = name.trim().replace(/\s+/g, ' ').toUpperCase();
      const payload = { name: cleanName };

      if (editingModel) {
        await updateVehicleModel(editingModel.id, payload);
      } else {
        await createVehicleModel(payload);
      }

      setIsModalOpen(false);
      reload();
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Failed to save vehicle model');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteVehicleModel(id);
      setDeleteConfirmId(null);
      await reload(vehicleModels.length === 1);
    } catch (err) {
      alert('Failed to delete vehicle model');
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-sm border border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Car className="w-5 h-5 text-indigo-600" />
            <span>Vehicle Model Master</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage vehicle models & customize spare part prices per model.
          </p>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center justify-center space-x-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors shadow-sm w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Vehicle Model</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder="Search vehicle model..."
            className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-500"
          />
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        </div>

        <span className="text-xs font-semibold text-slate-500">
          Total Vehicle Models: {total}
        </span>
      </div>

      {/* Vehicle Models Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          loading={loading}
          itemLabel="vehicle models"
          onPageChange={goToPage}
          onPageSizeChange={changePageSize}
        />
        <div className="overflow-x-auto">
          <table className="responsive-table w-full text-left text-sm text-slate-600">
            <thead className="bg-slate-800 text-white font-bold uppercase text-xs">
              <tr>
                <th className="px-6 py-3">S.No</th>
                <th className="px-6 py-3">Vehicle Model Name</th>
                <th className="px-6 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-slate-400">Loading vehicle models...</td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-red-500">{loadError}</td>
                </tr>
              ) : vehicleModels.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-8 text-center text-slate-400">No vehicle models found.</td>
                </tr>
              ) : (
                vehicleModels.map((model, idx) => (
                  <tr key={model.id} className="hover:bg-slate-50 transition-colors">
                    <td data-label="S.No" className="px-6 py-4 font-bold text-slate-400 w-24">{(page - 1) * pageSize + idx + 1}</td>
                    <td data-label="Vehicle Model Name" className="px-6 py-4 font-bold text-slate-900 uppercase">{model.name}</td>
                    <td data-label="Actions" className="px-6 py-4 text-center">
                      <div className="flex items-center justify-center space-x-2">
                        <button
                          onClick={() => handleOpenPricingModal(model)}
                          className="flex items-center space-x-1 px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 transition-colors"
                          title="Manage Product Prices for this Model"
                        >
                          <Tag className="w-3.5 h-3.5" />
                          <span>Product Prices</span>
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(model)}
                          className="p-1.5 text-amber-600 hover:text-amber-900 hover:bg-amber-50 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(model.id)}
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

      {/* Product Pricing Modal for Vehicle Model */}
      {pricingModalModel && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-3xl w-full border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Tag className="w-5 h-5 text-indigo-600" />
                  <span>Product Prices for Model: {pricingModalModel.name}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set custom spare part and service prices for <span className="font-bold text-slate-800">{pricingModalModel.name}</span>.
                </p>
              </div>
              <button
                onClick={() => setPricingModalModel(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pricingSuccessMsg && (
              <div className="mt-3 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-lg text-xs font-bold flex items-center space-x-2">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>{pricingSuccessMsg}</span>
              </div>
            )}

            <div className="overflow-y-auto flex-1 py-4 space-y-2">
              {loadingPricing ? (
                <div className="text-center py-8 text-slate-400 text-sm">Loading product prices...</div>
              ) : modelProductsList.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">No products available in master catalog.</div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="responsive-table w-full text-left text-sm text-slate-600">
                    <thead className="bg-slate-100 text-slate-800 font-bold uppercase text-[11px]">
                      <tr>
                        <th className="px-4 py-2">Product Name</th>
                        <th className="px-4 py-2 text-right">Global Default</th>
                        <th className="px-4 py-2 text-right">Model Price (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {modelProductsList.map((item) => (
                        <tr key={item.product_id} className="hover:bg-slate-50">
                          <td data-label="Product Name" className="px-4 py-2.5 font-bold text-slate-900 uppercase">
                            {item.product_name}
                            {item.is_custom_price && (
                              <span className="ml-2 inline-block px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-indigo-100 text-indigo-700">
                                Custom
                              </span>
                            )}
                          </td>
                          <td data-label="Global Default" className="px-4 py-2.5 text-right text-xs text-slate-400 font-semibold">
                            ₹ {item.global_default_price}
                          </td>
                          <td data-label="Model Price (₹)" className="px-4 py-2.5 text-right w-40">
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={priceMap[item.product_id] !== undefined ? priceMap[item.product_id] : item.price}
                                onChange={(e) =>
                                  setPriceMap({
                                    ...priceMap,
                                    [item.product_id]: e.target.value === '' ? 0 : Number(e.target.value)
                                  })
                                }
                                className="w-full pl-7 pr-2 py-1 bg-white border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 text-right"
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">
                {modelProductsList.length} products listed
              </span>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setPricingModalModel(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveBulkPrices}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-sm flex items-center space-x-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Save All Model Prices</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Vehicle Model Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingModel ? 'Edit Vehicle Model' : 'Add New Vehicle Model'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 bg-rose-50 text-rose-700 text-xs p-3 rounded-lg border border-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Vehicle Model Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. HIMALAYAN or TOYOTA URBAN CRUISER"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium uppercase focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
                >
                  {editingModel ? 'Update Model' : 'Save Model'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center border border-slate-200">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Delete Vehicle Model?</h3>
            <p className="text-xs text-slate-500 mb-6">
              Are you sure you want to delete this vehicle model from master? Existing bills with this model will not be changed.
            </p>
            <div className="flex items-center justify-center space-x-3">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-colors shadow-sm"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
