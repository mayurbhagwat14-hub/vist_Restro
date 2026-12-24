import { useEffect, useMemo, useState } from "react"
import {
  Plus,
  Trash2,
  Search,
  ArrowUp,
  ArrowDown,
  Save,
  Loader2,
  Tag,
  UtensilsCrossed,
} from "lucide-react"
import { toast } from "sonner"
import { adminAPI } from "@food/api"

const DEFAULT_CATEGORIES = ["Dessert", "Drink", "Starter", "Main", "Rice", "Bread", "Soup", "Side"]

const resolveFoodImage = (food) => {
  if (!food) return ""
  const raw =
    (typeof food.image === "string" && food.image.trim()) ||
    food.image?.url ||
    (typeof food.imageUrl === "string" && food.imageUrl.trim()) ||
    food.imageUrl?.url ||
    (Array.isArray(food.images)
      ? (typeof food.images[0] === "string" ? food.images[0] : food.images[0]?.url)
      : "") ||
    (typeof food.thumbnail === "string" && food.thumbnail.trim()) ||
    ""
  if (!raw) return ""
  if (/^https?:\/\//i.test(raw) || raw.startsWith("data:") || raw.startsWith("blob:")) {
    return raw
  }
  const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/api\/?$/, "")
  if (base && raw.startsWith("/")) return `${base}${raw}`
  return raw
}

function FoodThumb({ src, alt, className = "w-11 h-11" }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [src])
  if (!src || failed) {
    return (
      <div className={`${className} rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0`}>
        <UtensilsCrossed className="w-4 h-4" />
      </div>
    )
  }
  return (
    <img
      src={src}
      alt={alt}
      className={`${className} rounded-lg object-cover bg-slate-100 shrink-0`}
      onError={() => setFailed(true)}
    />
  )
}

export default function CompleteYourMeal() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isEnabled, setIsEnabled] = useState(true)
  const [showAllTab, setShowAllTab] = useState(true)
  const [title, setTitle] = useState("Complete your meal")
  const [subtitle, setSubtitle] = useState("Desserts, drinks, starters & more you may like")
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES)
  const [newCategory, setNewCategory] = useState("")
  const [selectedItems, setSelectedItems] = useState([])

  const [allFoods, setAllFoods] = useState([])
  const [menuCategories, setMenuCategories] = useState([])
  const [foodsLoading, setFoodsLoading] = useState(false)
  const [foodSearch, setFoodSearch] = useState("")
  const [foodCategoryFilter, setFoodCategoryFilter] = useState("All")
  const [pickerCategory, setPickerCategory] = useState("AUTO")

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      setFoodsLoading(true)
      try {
        const [configRes, foodsRes, categoriesRes] = await Promise.all([
          adminAPI.getCompleteYourMeal(),
          adminAPI.getFoods({ limit: 500 }),
          adminAPI.getCategories({ limit: 500 }).catch(() => null),
        ])

        const rawCats =
          categoriesRes?.data?.data?.categories ||
          categoriesRes?.data?.categories ||
          categoriesRes?.data?.data ||
          []
        const dbCatNames = [...new Set(
          (Array.isArray(rawCats) ? rawCats : [])
            .map((c) => String(c?.name || c?.categoryName || "").trim())
            .filter(Boolean)
        )]
        setMenuCategories(dbCatNames)

        const cfg = configRes?.data?.data || {}
        setIsEnabled(cfg.isEnabled !== false)
        setShowAllTab(cfg.showAllTab !== false)
        setTitle(cfg.title || "Complete your meal")
        setSubtitle(cfg.subtitle ?? "Desserts, drinks, starters & more you may like")

        const loadedCats = Array.isArray(cfg.categories) && cfg.categories.length > 0
          ? cfg.categories
          : (dbCatNames.length > 0 ? dbCatNames : DEFAULT_CATEGORIES)
        setCategories(loadedCats)
        setSelectedItems(Array.isArray(cfg.items) ? cfg.items : [])

        const foodsList =
          foodsRes?.data?.data?.foods ||
          foodsRes?.data?.foods ||
          foodsRes?.data?.data ||
          []
        setAllFoods(Array.isArray(foodsList) ? foodsList : [])
      } catch (err) {
        toast.error(err?.response?.data?.message || "Failed to load Complete Your Meal settings")
      } finally {
        setLoading(false)
        setFoodsLoading(false)
      }
    }
    void loadData()
  }, [])

  const selectedIds = useMemo(
    () => new Set(selectedItems.map((it) => String(it.foodId))),
    [selectedItems]
  )

  const availableFoodCategories = useMemo(() => {
    const fromFoods = allFoods
      .map((f) => String(f.categoryName || f.category || "").trim())
      .filter(Boolean)
    return [...new Set([...menuCategories, ...fromFoods])]
  }, [menuCategories, allFoods])

  const unaddedMenuCategories = useMemo(
    () => availableFoodCategories.filter((c) => !categories.some((existing) => existing.toLowerCase() === c.toLowerCase())),
    [availableFoodCategories, categories]
  )

  const filteredFoods = useMemo(() => {
    const q = foodSearch.trim().toLowerCase()
    return allFoods
      .filter((f) => {
        const id = String(f._id || f.id || "")
        if (!id) return false
        const cat = String(f.categoryName || f.category || "").trim()
        if (foodCategoryFilter !== "All" && cat.toLowerCase() !== foodCategoryFilter.toLowerCase()) {
          return false
        }
        if (!q) return true
        const name = String(f.name || "").toLowerCase()
        const rest = String(f.restaurantId?.restaurantName || f.restaurantId?.name || f.restaurantName || "").toLowerCase()
        return name.includes(q) || cat.toLowerCase().includes(q) || rest.includes(q)
      })
      .slice(0, 80)
  }, [allFoods, foodSearch, foodCategoryFilter])

  const persistConfig = async (overrides = {}, { silent = false } = {}) => {
    const nextEnabled = overrides.isEnabled !== undefined ? overrides.isEnabled : isEnabled
    const nextShowAllTab = overrides.showAllTab !== undefined ? overrides.showAllTab : showAllTab
    const nextTitle = (overrides.title !== undefined ? overrides.title : title).trim() || "Complete your meal"
    const nextSubtitle = (overrides.subtitle !== undefined ? overrides.subtitle : subtitle).trim()
    const nextCategories = overrides.categories !== undefined ? overrides.categories : categories
    const nextItems = (overrides.items !== undefined ? overrides.items : selectedItems).map((it, idx) => ({
      ...it,
      sortOrder: idx,
    }))

    setSaving(true)
    try {
      const res = await adminAPI.updateCompleteYourMeal({
        isEnabled: nextEnabled,
        showAllTab: nextShowAllTab,
        includeMenuFallback: false,
        title: nextTitle,
        subtitle: nextSubtitle,
        categories: nextCategories,
        items: nextItems,
      })
      const updated = res?.data?.data
      if (updated) {
        setCategories(updated.categories || nextCategories)
        setSelectedItems(updated.items || nextItems)
      }
      if (!silent) toast.success("Complete Your Meal settings saved!")
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  const handleAddCategory = (e) => {
    e?.preventDefault()
    const trimmed = newCategory.trim()
    if (!trimmed) return
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      toast.info("Category already exists")
      return
    }
    const nextCats = [...categories, trimmed]
    setCategories(nextCats)
    setNewCategory("")
    void persistConfig({ categories: nextCats }, { silent: true })
  }

  const handleQuickAddCategory = (catName) => {
    if (!catName) return
    if (categories.some((c) => c.toLowerCase() === catName.toLowerCase())) return
    const nextCats = [...categories, catName]
    setCategories(nextCats)
    void persistConfig({ categories: nextCats }, { silent: true })
  }

  const handleAddAllMenuCategories = () => {
    if (unaddedMenuCategories.length === 0) return
    const nextCats = [...categories, ...unaddedMenuCategories]
    setCategories(nextCats)
    toast.success(`Added ${unaddedMenuCategories.length} menu categories`)
    void persistConfig({ categories: nextCats }, { silent: true })
  }

  const handleRemoveCategory = (cat) => {
    if (categories.length <= 1) {
      toast.error("At least 1 category is required")
      return
    }
    const next = categories.filter((c) => c !== cat)
    const nextItems = selectedItems.filter((it) => String(it.categoryTag || "").toLowerCase() !== cat.toLowerCase())
    setCategories(next)
    setSelectedItems(nextItems)
    if (pickerCategory === cat) setPickerCategory("AUTO")
    void persistConfig({ categories: next, items: nextItems }, { silent: true })
  }

  const handleMoveCategory = (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= categories.length) return
    const next = [...categories]
    const temp = next[index]
    next[index] = next[target]
    next[target] = temp
    setCategories(next)
    void persistConfig({ categories: next }, { silent: true })
  }

  const handleMakeFoodAvailable = async (foodId, foodName) => {
    try {
      await adminAPI.updateFood(foodId, { isAvailable: true })
      setSelectedItems((prev) =>
        prev.map((it) => (String(it.foodId) === String(foodId) ? { ...it, isAvailable: true } : it))
      )
      setAllFoods((prev) =>
        prev.map((f) => (String(f._id || f.id) === String(foodId) ? { ...f, isAvailable: true } : f))
      )
      toast.success(`"${foodName}" is now Available in User Cart`)
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to update food availability")
    }
  }

  const resolveTagForFood = (food) => {
    if (pickerCategory && pickerCategory !== "AUTO") return pickerCategory
    const foodCat = String(food.categoryName || food.category || "").trim()
    if (foodCat) {
      if (!categories.some((c) => c.toLowerCase() === foodCat.toLowerCase())) {
        setCategories((prev) => (prev.some((c) => c.toLowerCase() === foodCat.toLowerCase()) ? prev : [...prev, foodCat]))
      }
      return foodCat
    }
    return categories[0] || "More"
  }

  const buildMealItem = (food, sortOrder, tag) => {
    const foodId = String(food._id || food.id || "")
    const restObj = food.restaurantId && typeof food.restaurantId === "object" ? food.restaurantId : null
    return {
      foodId,
      name: food.name || "",
      price: Number(food.price) || 0,
      image: resolveFoodImage(food),
      description: food.description || "",
      foodType: food.foodType || "Veg",
      categoryTag: tag,
      restaurantId: String(restObj?._id || food.restaurantId || ""),
      restaurantName: restObj?.restaurantName || restObj?.name || food.restaurantName || "",
      sortOrder,
    }
  }

  const handleAddFoodItem = (food) => {
    const foodId = String(food._id || food.id || "")
    if (!foodId || selectedIds.has(foodId)) return
    const tag = resolveTagForFood(food)
    const nextCats = categories.some((c) => c.toLowerCase() === tag.toLowerCase()) ? categories : [...categories, tag]
    const newItem = buildMealItem(food, selectedItems.length, tag)
    const nextItems = [...selectedItems, newItem]
    setSelectedItems(nextItems)
    if (food.isAvailable === false) {
      toast.warning(`Added "${food.name}" — Note: It is marked Unavailable in Foods List, so enable it there to show in User Cart.`)
    } else {
      toast.success(`Added "${food.name}" under ${tag}`)
    }
    void persistConfig({ categories: nextCats, items: nextItems }, { silent: true })
  }

  const handleAddAllFiltered = () => {
    const toAdd = filteredFoods.filter((f) => {
      const id = String(f._id || f.id || "")
      return id && !selectedIds.has(id)
    })
    if (toAdd.length === 0) {
      toast.info("All filtered foods are already added")
      return
    }
    const newCats = []
    const itemsToAppend = toAdd.map((food, idx) => {
      let tag = pickerCategory
      if (!tag || tag === "AUTO") {
        const foodCat = String(food.categoryName || food.category || "").trim()
        tag = foodCat || categories[0] || "More"
        if (foodCat && !categories.some((c) => c.toLowerCase() === foodCat.toLowerCase()) && !newCats.some((c) => c.toLowerCase() === foodCat.toLowerCase())) {
          newCats.push(foodCat)
        }
      }
      return buildMealItem(food, selectedItems.length + idx, tag)
    })
    const nextCats = newCats.length > 0 ? [...categories, ...newCats] : categories
    const nextItems = [...selectedItems, ...itemsToAppend]
    if (newCats.length > 0) {
      setCategories(nextCats)
    }
    setSelectedItems(nextItems)
    toast.success(`Added ${itemsToAppend.length} foods`)
    void persistConfig({ categories: nextCats, items: nextItems }, { silent: true })
  }

  const handleRemoveItem = (foodId) => {
    const nextItems = selectedItems.filter((it) => String(it.foodId) !== String(foodId))
    setSelectedItems(nextItems)
    void persistConfig({ items: nextItems }, { silent: true })
  }

  const handleItemCategoryChange = (foodId, nextTag) => {
    const nextItems = selectedItems.map((it) =>
      String(it.foodId) === String(foodId) ? { ...it, categoryTag: nextTag } : it
    )
    setSelectedItems(nextItems)
    void persistConfig({ items: nextItems }, { silent: true })
  }

  const handleMoveItem = (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= selectedItems.length) return
    const copy = [...selectedItems]
    const temp = copy[index]
    copy[index] = copy[target]
    copy[target] = temp
    const nextItems = copy.map((it, idx) => ({ ...it, sortOrder: idx }))
    setSelectedItems(nextItems)
    void persistConfig({ items: nextItems }, { silent: true })
  }

  const handleSave = async () => {
    await persistConfig()
  }

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[320px]">
        <Loader2 className="w-7 h-7 animate-spin text-[#5C381E]" />
      </div>
    )
  }

  return (
    <div className="p-4 lg:p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FAF5ED] border border-[#E8DEC8] flex items-center justify-center text-[#5C381E] shrink-0">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Complete Your Meal</h1>
            <p className="text-sm text-slate-500">
              Manage dynamic categories and food items shown in the User Cart&apos;s &ldquo;Complete your meal&rdquo; section.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#5C381E] hover:bg-[#4a2c17] text-white text-sm font-semibold disabled:opacity-60 transition-colors shrink-0"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? "Saving..." : "Save Changes"}</span>
        </button>
      </div>

      {/* General Settings */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Section Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Complete your meal"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#5C381E]/30 focus:border-[#5C381E]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Section Subtitle</label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Desserts, drinks, starters & more you may like"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#5C381E]/30 focus:border-[#5C381E]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => {
                const next = e.target.checked
                setIsEnabled(next)
                void persistConfig({ isEnabled: next }, { silent: true })
              }}
              className="w-4 h-4 accent-[#5C381E] rounded"
            />
            <span className="text-sm font-medium text-slate-800">Show section in User Cart</span>
          </label>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showAllTab}
              onChange={(e) => {
                const next = e.target.checked
                setShowAllTab(next)
                void persistConfig({ showAllTab: next }, { silent: true })
              }}
              className="w-4 h-4 accent-[#5C381E] rounded"
            />
            <span className="text-sm font-medium text-slate-800">
              Show &ldquo;All&rdquo; category tab in User Cart
            </span>
          </label>
        </div>
      </div>

      {/* Dynamic Categories */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-[#5C381E]" />
          <h2 className="text-base font-bold text-slate-900">Categories ({categories.length})</h2>
        </div>

        <form onSubmit={handleAddCategory} className="flex gap-2 max-w-md">
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Add category (e.g. Dessert, Drink, Combo)"
            className="flex-1 h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#5C381E]/30 focus:border-[#5C381E]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {showAllTab ? (
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#5C381E] text-white text-xs font-semibold">
              <span>All</span>
              <button
                type="button"
                onClick={() => {
                  setShowAllTab(false)
                  void persistConfig({ showAllTab: false }, { silent: true })
                }}
                className="hover:text-red-200 transition-colors"
                title="Hide All tab from User Cart"
              >
                ×
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowAllTab(true)
                void persistConfig({ showAllTab: true }, { silent: true })
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-dashed border-slate-300 text-slate-600 hover:border-[#5C381E] hover:text-[#5C381E] text-xs font-semibold transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Show &ldquo;All&rdquo; tab</span>
            </button>
          )}

          {categories.map((cat, idx) => (
            <span
              key={cat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAF5ED] border border-[#E8DEC8] text-[#5C381E] text-xs font-semibold"
            >
              {idx > 0 && (
                <button
                  type="button"
                  onClick={() => handleMoveCategory(idx, -1)}
                  className="hover:text-slate-900 opacity-60 hover:opacity-100"
                  title="Move left"
                >
                  ‹
                </button>
              )}
              <span>{cat}</span>
              {idx < categories.length - 1 && (
                <button
                  type="button"
                  onClick={() => handleMoveCategory(idx, 1)}
                  className="hover:text-slate-900 opacity-60 hover:opacity-100"
                  title="Move right"
                >
                  ›
                </button>
              )}
              <button
                type="button"
                onClick={() => handleRemoveCategory(cat)}
                className="hover:text-red-600 transition-colors ml-0.5"
                title={`Remove ${cat}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* Two-column: Selected Items + Food Picker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Curated Items */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Selected Foods ({selectedItems.length})
            </h2>
            <span className="text-xs text-slate-500">Shown first in User Cart</span>
          </div>

          {selectedItems.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">No custom foods selected yet</p>
              <p className="text-xs text-slate-500">
                Use &ldquo;Add Foods from Menu&rdquo; on the right to pick specific foods or click &ldquo;+ Add All&rdquo; for a category, then click Save Changes.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {selectedItems.map((item, idx) => (
                <div
                  key={item.foodId}
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50"
                >
                  <FoodThumb src={resolveFoodImage(item)} alt={item.name} className="w-12 h-12" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                      {item.isAvailable === false && (
                        <>
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-semibold shrink-0">
                            Unavailable
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleMakeFoodAvailable(item.foodId, item.name)}
                            className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold shrink-0"
                            title="Mark Available so it shows in User Cart"
                          >
                            Enable
                          </button>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      ₹{item.price} {item.restaurantName ? `• ${item.restaurantName}` : ""}
                    </p>
                  </div>

                  <select
                    value={item.categoryTag || categories[0] || "More"}
                    onChange={(e) => handleItemCategoryChange(item.foodId, e.target.value)}
                    className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 max-w-[130px]"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveItem(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-white disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveItem(idx, 1)}
                      disabled={idx === selectedItems.length - 1}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-white disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.foodId)}
                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                      title="Remove"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Food Picker */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 text-[#5C381E]" />
              <h2 className="text-base font-bold text-slate-900">Add Foods from Menu</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Assign tag:</span>
              <select
                value={pickerCategory}
                onChange={(e) => setPickerCategory(e.target.value)}
                className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 max-w-[150px]"
              >
                <option value="AUTO">Auto (Food Category)</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={foodSearch}
                onChange={(e) => setFoodSearch(e.target.value)}
                placeholder="Search food name, category, or restaurant..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#5C381E]/30 focus:border-[#5C381E]"
              />
            </div>

            <select
              value={foodCategoryFilter}
              onChange={(e) => setFoodCategoryFilter(e.target.value)}
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 sm:w-44"
            >
              <option value="All">All Categories ({allFoods.length})</option>
              {availableFoodCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {filteredFoods.length > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Showing {filteredFoods.length} items</span>
              <button
                type="button"
                onClick={handleAddAllFiltered}
                className="font-semibold text-[#5C381E] hover:underline"
              >
                + Add all shown
              </button>
            </div>
          )}

          {foodsLoading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : (
            <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
              {filteredFoods.map((food) => {
                const id = String(food._id || food.id || "")
                const alreadyAdded = selectedIds.has(id)
                const restName =
                  food.restaurantId?.restaurantName ||
                  food.restaurantId?.name ||
                  food.restaurantName ||
                  ""
                return (
                  <div
                    key={id}
                    className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 hover:border-slate-300 transition-colors"
                  >
                    <FoodThumb src={resolveFoodImage(food)} alt={food.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-slate-900 truncate">{food.name}</p>
                        {food.isAvailable === false && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-semibold shrink-0">
                            Unavailable
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        ₹{food.price} {food.categoryName ? `• ${food.categoryName}` : ""} {restName ? `• ${restName}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddFoodItem(food)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                        alreadyAdded
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                          : "bg-[#5C381E] hover:bg-[#4a2c17] text-white"
                      }`}
                    >
                      {alreadyAdded ? "Added" : "+ Add"}
                    </button>
                  </div>
                )
              })}
              {filteredFoods.length === 0 && (
                <p className="text-center text-sm text-slate-500 py-8">No matching foods found.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
