import { useEffect, useMemo, useState } from "react"
import {
  Sparkles,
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

function FoodThumb({ src, alt, className = "w-11 h-11" }) {
  const [failed, setFailed] = useState(false)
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
  const [includeMenuFallback, setIncludeMenuFallback] = useState(true)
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
        setIncludeMenuFallback(cfg.includeMenuFallback !== false)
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

  const handleAddCategory = (e) => {
    e?.preventDefault()
    const trimmed = newCategory.trim()
    if (!trimmed) return
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      toast.info("Category already exists")
      return
    }
    setCategories((prev) => [...prev, trimmed])
    setNewCategory("")
  }

  const handleQuickAddCategory = (catName) => {
    if (!catName) return
    if (categories.some((c) => c.toLowerCase() === catName.toLowerCase())) return
    setCategories((prev) => [...prev, catName])
  }

  const handleAddAllMenuCategories = () => {
    if (unaddedMenuCategories.length === 0) return
    setCategories((prev) => [...prev, ...unaddedMenuCategories])
    toast.success(`Added ${unaddedMenuCategories.length} menu categories`)
  }

  const handleRemoveCategory = (cat) => {
    if (categories.length <= 1) {
      toast.error("At least 1 category is required")
      return
    }
    const next = categories.filter((c) => c !== cat)
    setCategories(next)
    if (pickerCategory === cat) setPickerCategory("AUTO")
    setSelectedItems((prev) =>
      prev.map((it) => (it.categoryTag === cat ? { ...it, categoryTag: next[0] || "More" } : it))
    )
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
      image: food.image || (Array.isArray(food.images) ? food.images[0] : "") || "",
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
    const newItem = buildMealItem(food, selectedItems.length, tag)
    setSelectedItems((prev) => [...prev, newItem])
    toast.success(`Added "${food.name}" under ${tag}`)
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
    if (newCats.length > 0) {
      setCategories((prev) => [...prev, ...newCats])
    }
    setSelectedItems((prev) => [...prev, ...itemsToAppend])
    toast.success(`Added ${itemsToAppend.length} foods`)
  }

  const handleRemoveItem = (foodId) => {
    setSelectedItems((prev) => prev.filter((it) => String(it.foodId) !== String(foodId)))
  }

  const handleItemCategoryChange = (foodId, nextTag) => {
    setSelectedItems((prev) =>
      prev.map((it) => (String(it.foodId) === String(foodId) ? { ...it, categoryTag: nextTag } : it))
    )
  }

  const handleMoveItem = (index, direction) => {
    const target = index + direction
    if (target < 0 || target >= selectedItems.length) return
    setSelectedItems((prev) => {
      const copy = [...prev]
      const temp = copy[index]
      copy[index] = copy[target]
      copy[target] = temp
      return copy.map((it, idx) => ({ ...it, sortOrder: idx }))
    })
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await adminAPI.updateCompleteYourMeal({
        isEnabled,
        includeMenuFallback,
        title: title.trim() || "Complete your meal",
        subtitle: subtitle.trim(),
        categories,
        items: selectedItems.map((it, idx) => ({ ...it, sortOrder: idx })),
      })
      const updated = res?.data?.data
      if (updated) {
        setCategories(updated.categories || categories)
        setSelectedItems(updated.items || selectedItems)
      }
      toast.success("Complete Your Meal settings saved!")
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save settings")
    } finally {
      setSaving(false)
    }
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
            <Sparkles className="w-5 h-5" />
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
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#5C381E] rounded"
            />
            <span className="text-sm font-medium text-slate-800">Show section in User Cart</span>
          </label>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeMenuFallback}
              onChange={(e) => setIncludeMenuFallback(e.target.checked)}
              className="w-4 h-4 accent-[#5C381E] rounded"
            />
            <span className="text-sm font-medium text-slate-800">
              Also auto-suggest restaurant menu items matching categories
            </span>
          </label>
        </div>
      </div>

      {/* Dynamic Categories */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#5C381E]" />
            <h2 className="text-base font-bold text-slate-900">Categories ({categories.length})</h2>
          </div>
          {unaddedMenuCategories.length > 0 && (
            <button
              type="button"
              onClick={handleAddAllMenuCategories}
              className="text-xs font-semibold text-[#5C381E] hover:underline"
            >
              + Add all {unaddedMenuCategories.length} menu categories
            </button>
          )}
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

        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <span
              key={cat}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FAF5ED] border border-[#E8DEC8] text-[#5C381E] text-xs font-semibold"
            >
              <span>{cat}</span>
              <button
                type="button"
                onClick={() => handleRemoveCategory(cat)}
                className="hover:text-red-600 transition-colors"
                title={`Remove ${cat}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>

        {unaddedMenuCategories.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 mb-2">
              Categories from your Menu (click to add):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {unaddedMenuCategories.map((catName) => (
                <button
                  key={catName}
                  type="button"
                  onClick={() => handleQuickAddCategory(catName)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 hover:bg-[#FAF5ED] hover:border-[#E8DEC8] text-slate-700 hover:text-[#5C381E] text-xs font-medium transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>{catName}</span>
                </button>
              ))}
            </div>
          </div>
        )}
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
                  <FoodThumb src={item.image} alt={item.name} className="w-12 h-12" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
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
                    <FoodThumb src={food.image} alt={food.name} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">{food.name}</p>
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
