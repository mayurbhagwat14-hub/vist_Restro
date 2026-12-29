// src/context/cart-context.jsx
import { createContext, useContext, useEffect, useMemo, useState, useRef } from "react"
import { buildCartLineId } from "@food/utils/foodVariants"
import apiClient from "@food/api/axios"
import { toast } from "sonner"

const debugLog = (...args) => {}
const debugWarn = (...args) => {}
const debugError = (...args) => {}


// Default cart context value to prevent errors during initial render
const defaultCartContext = {
  _isProvider: false, // Flag to identify if this is from the actual provider
  cart: [],
  items: [],
  itemCount: 0,
  total: 0,
  lastAddEvent: null,
  lastRemoveEvent: null,
  addToCart: () => {
    debugWarn('CartProvider not available - addToCart called');
  },
  removeFromCart: () => {
    debugWarn('CartProvider not available - removeFromCart called');
  },
  updateQuantity: () => {
    debugWarn('CartProvider not available - updateQuantity called');
  },
  getCartCount: () => 0,
  isInCart: () => false,
  getCartItem: () => null,
  clearCart: () => {
    debugWarn('CartProvider not available - clearCart called');
  },
  cleanCartForRestaurant: () => {
    debugWarn('CartProvider not available - cleanCartForRestaurant called');
  },
  replaceCart: () => {
    debugWarn('CartProvider not available - replaceCart called');
  },
}

const CartContext = createContext(defaultCartContext)

// Helper to validate a MongoDB ObjectId string (24-char hex)
function isValidObjectId(id) {
  if (!id) return false;
  if (typeof id !== 'string') return false;
  return /^[0-9a-fA-F]{24}$/.test(id);
}

// Helper to extract a clean, validated restaurantId string from any value
// (handles populated Mongoose objects, ObjectId instances, corrupted "[object Object]" strings)
function extractRestaurantId(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') {
    const candidate =
      raw._id?.toString() ||
      raw.restaurantId?.toString() ||
      raw.id?.toString() ||
      null;
    return isValidObjectId(candidate) ? candidate : null;
  }
  const str = String(raw);
  return isValidObjectId(str) ? str : null;
}

const normalizeCartData = (rawCart) => {

  if (!Array.isArray(rawCart)) return []

  const normalized = rawCart
    .filter((item) => item && typeof item === "object")
    .map((item, index) => {
      const parsedQuantity = Number(item.quantity)
      const parsedPrice = Number(item.price)
      const normalizedRestaurantName =
        typeof item.restaurant === "string"
          ? item.restaurant
          : typeof item.restaurant?.name === "string"
            ? item.restaurant.name
            : ""

      // Safely extract restaurantId — it may be a populated Mongoose object from reorder flow,
      // OR a corrupted "[object Object]" string from old localStorage data.
      const rawRestaurantId =
        item.restaurantId ||
        item.restaurant_id ||
        item.restaurant?._id ||
        item.restaurant?.restaurantId ||
        null;
      // Only accept valid 24-char hex ObjectId strings — reject everything else
      const normalizedRestaurantId = extractRestaurantId(rawRestaurantId);

      const normalizedImage =
        item.image ||
        item.imageUrl ||
        item.product?.imageUrl ||
        item.product?.image ||
        ""

      const baseItemId =
        item.itemId ||
        item.productId ||
        item.foodId ||
        item.baseItemId ||
        item.menuItemId ||
        item.id ||
        item._id ||
        `cart-item-${index}`

      const variantId = item.variantId || item.variant?._id || item.variant?.id || ""
      const variantName =
        typeof item.variantName === "string"
          ? item.variantName
          : typeof item.variant?.name === "string"
            ? item.variant.name
            : ""
      const parsedVariantPrice = Number(
        item.variantPrice ?? item.variant?.price ?? item.price,
      )
      const lineItemId =
        item.lineItemId ||
        item.cartLineId ||
        buildCartLineId(baseItemId, variantId)

        const name = item.name || item.product?.name || "Item";
        const nameLower = name.toLowerCase();
        
        // Strict cache sanitation: If it was wrongly cached as Veg previously, override it
        let currentFoodType = item.foodType;
        if (nameLower.includes("chicken") || nameLower.includes("salmon") || nameLower.includes("tart")) {
          currentFoodType = "Non-Veg";
        }
        
        const finalFoodType = currentFoodType || (item.isVeg !== false ? "Veg" : "Non-Veg");

        return {
          ...item,
          id: lineItemId,
          lineItemId,
          itemId: String(baseItemId),
          productId: String(baseItemId),
          variantId: variantId ? String(variantId) : "",
          variantName,
          variantPrice: Number.isFinite(parsedVariantPrice) ? parsedVariantPrice : 0,
          name: name,
          quantity:
            Number.isFinite(parsedQuantity) && parsedQuantity > 0
              ? Math.floor(parsedQuantity)
              : 1,
          price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
          foodType: finalFoodType,
          isVeg: finalFoodType === "Veg",
          category: item.category || item.moduleType || "food",
          moduleType: item.moduleType || item.category || "food",
          restaurant: normalizedRestaurantName,
          restaurantId: normalizedRestaurantId,
          image: normalizedImage,
          imageUrl: normalizedImage,
        }
      })
      
  // Deduplicate and merge corrupted grocery/accessories items from local storage
  const mergedCart = [];
  for (const item of normalized) {
    if (item.moduleType === 'grocery' || item.moduleType === 'accessories') {
      const existing = mergedCart.find(i => 
        (i.moduleType === 'grocery' || i.moduleType === 'accessories') &&
        i.itemId === item.itemId &&
        String(i.storeId || i.restaurantId || "") === String(item.storeId || item.restaurantId || "") &&
        String(i.variant || i.size || "") === String(item.variant || item.size || "")
      );

      if (existing) {
        existing.quantity += item.quantity;
      } else {
        mergedCart.push(item);
      }
    } else {
      mergedCart.push(item);
    }
    
  }

  return mergedCart;
}

const resolveCartEntryId = (items, itemId, variantId = "") => {
  const normalizedItemId = String(itemId || "")
  const safeItems = Array.isArray(items) ? items : []

  const directMatch = safeItems.find((item) => item.id === normalizedItemId)
  if (directMatch) return directMatch.id

  const preferredId = buildCartLineId(normalizedItemId, variantId)

  const exactMatch = safeItems.find((item) => item.id === preferredId)
  if (exactMatch) return exactMatch.id

  if (!variantId) {
    const legacyBaseMatch = safeItems.find(
      (item) =>
        String(item.itemId || item.productId || item.id || "") === normalizedItemId &&
        !String(item.variantId || "").trim(),
    )
    if (legacyBaseMatch) return legacyBaseMatch.id
  }

  return preferredId
}

export function CartProvider({ children }) {
  // Safe init (works with SSR and bad JSON)
  const [cart, setCart] = useState(() => {
    if (typeof window === "undefined") return []
    try {
      const saved = localStorage.getItem("cart")
      const parsed = saved ? JSON.parse(saved) : []
      return normalizeCartData(parsed)
    } catch {
      return []
    }
  })
  // Track last add event for animation
  const [lastAddEvent, setLastAddEvent] = useState(null)
  // Track last remove event for animation
  const [lastRemoveEvent, setLastRemoveEvent] = useState(null)

  const pendingQuantitiesRef = useRef({})
  const activeStockChecks = useRef({})

  const checkStock = async (itemId, moduleType) => {
    const key = `${moduleType}:${itemId}`
    if (activeStockChecks.current[key]) {
      return activeStockChecks.current[key]
    }

    const promise = apiClient.get('/food/stock/validate', {
      params: { itemId, moduleType }
    }).then(res => {
      delete activeStockChecks.current[key]
      if (res.data && res.data.success) {
        return {
          stock: Number(res.data.stock) || 0,
          isAvailable: res.data.isAvailable !== false
        }
      }
      return { stock: 0, isAvailable: false }
    }).catch(err => {
      delete activeStockChecks.current[key]
      console.error('Stock validation error:', err)
      return null
    })

    activeStockChecks.current[key] = promise
    return promise
  }


  // Persist to localStorage whenever cart changes
  useEffect(() => {
    try {
      if (cart.length === 0) {
        localStorage.removeItem("cart")
      } else {
        localStorage.setItem("cart", JSON.stringify(normalizeCartData(cart)))
      }
    } catch {
      // ignore storage errors (private mode, quota, etc.)
    }
  }, [cart])

  // Sync cart across multiple tabs
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === "cart") {
        try {
          const parsed = e.newValue ? JSON.parse(e.newValue) : [];
          setCart(normalizeCartData(parsed));
        } catch {
          setCart([]);
        }
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const addToCart = async (item, sourcePosition = null) => {
    const safeCart = normalizeCartData(cart)
    const isFood = (item?.moduleType || undefined) === 'food';
    
    // Auto-fill default restaurant info for food if missing
    if (isFood) {
      if (!item.restaurant) item.restaurant = 'Visit Restaurant Kitchen';
      if (!item.restaurantId) item.restaurantId = '6a47438661bc505016a5ad33';
    }

    if (isFood && !item?.restaurantId && !item?.restaurant) {
      return {
        ok: false,
        error: 'Item is missing restaurant information. Please refresh the page.',
        code: 'MISSING_RESTAURANT'
      }
    }

    const baseItemId = item.itemId || item.productId || item.foodId || item.id || item._id;
    const moduleType = item.moduleType || item.category || undefined;

    let itemIdToUse = item.id;
    let existing = null;

    if (moduleType === 'grocery' || moduleType === 'accessories') {
      const baseId = String(baseItemId);
      const storeId = String(item.storeId || item.restaurantId || "");
      const variantStr = String(item.variant || item.size || "");

      existing = safeCart.find(i => {
        const iModule = i.moduleType || i.category || undefined;
        if (iModule !== moduleType) return false;
        
        const iBaseId = String(i.itemId || i.productId || i.foodId || i.id || i._id || "");
        const iStoreId = String(i.storeId || i.restaurantId || "");
        const iVariantStr = String(i.variant || i.size || "");

        return iBaseId === baseId && iStoreId === storeId && iVariantStr === variantStr;
      });

      if (existing) {
        itemIdToUse = existing.id;
      }
    } else {
      existing = safeCart.find((i) => i.id === item.id);
    }

    const currentQty = existing ? existing.quantity : 0

    const pendingKey = itemIdToUse
    const currentPending = pendingQuantitiesRef.current[pendingKey] || 0
    const nextPending = Math.max(currentQty, currentPending) + 1
    pendingQuantitiesRef.current[pendingKey] = nextPending

    try {
      const stockInfo = await checkStock(baseItemId, moduleType)

      if (!stockInfo || !stockInfo.isAvailable || stockInfo.stock <= 0) {
        toast.error("❌ This item is currently out of stock.")
        pendingQuantitiesRef.current[pendingKey] = currentQty
        return { ok: false }
      }

      if (nextPending > stockInfo.stock) {
        toast.warning(`⚠️ Only ${stockInfo.stock} items are available in stock.`)
        pendingQuantitiesRef.current[pendingKey] = currentQty
        return { ok: false }
      }

      setCart((prev) => {
        const safePrev = normalizeCartData(prev)
        const existingInState = safePrev.find((i) => i.id === itemIdToUse)
        if (existingInState) {
          if (sourcePosition) {
            setLastAddEvent({
              product: {
                id: itemIdToUse,
                name: item.name,
                imageUrl: item.image || item.imageUrl,
                moduleType: item.moduleType || undefined,
              },
              sourcePosition,
            })
            setTimeout(() => setLastAddEvent(null), 1500)
          }
          return safePrev.map((i) =>
            i.id === itemIdToUse ? { ...i, quantity: i.quantity + 1 } : i
          )
        }
        const newItem = { ...item, moduleType, quantity: 1 }
        
        if (sourcePosition) {
          setLastAddEvent({
            product: {
              id: item.id,
              name: item.name,
              imageUrl: item.image || item.imageUrl,
              moduleType: item.moduleType || undefined,
            },
            sourcePosition,
          })
          setTimeout(() => setLastAddEvent(null), 1500)
        }
        
        return [...safePrev, newItem]
      })

      return { ok: true }
    } catch (err) {
      console.error(err)
      pendingQuantitiesRef.current[pendingKey] = currentQty
      return { ok: false }
    }
  }

  const removeFromCart = (itemId, sourcePosition = null, productInfo = null) => {
    setCart((prev) => {
      const safePrev = normalizeCartData(prev)
      const resolvedItemId = resolveCartEntryId(safePrev, itemId)
      const itemToRemove = safePrev.find((i) => i.id === resolvedItemId)
      if (itemToRemove && sourcePosition && productInfo) {
        // Set last remove event for animation
        setLastRemoveEvent({
          product: {
            id: productInfo.id || itemToRemove.id,
            name: productInfo.name || itemToRemove.name,
            imageUrl: productInfo.imageUrl || productInfo.image || itemToRemove.image || itemToRemove.imageUrl,
            moduleType: productInfo.moduleType || itemToRemove.moduleType || undefined,
          },
          sourcePosition,
        })
        // Clear after animation completes
        setTimeout(() => setLastRemoveEvent(null), 1500)
      }
      return safePrev.filter((i) => i.id !== resolvedItemId)
    })
  }

  const updateQuantity = async (itemId, quantity, sourcePosition = null, productInfo = null) => {
    const safeCart = normalizeCartData(cart)
    const resolvedItemId = resolveCartEntryId(safeCart, itemId)
    const existingItem = safeCart.find((i) => i.id === resolvedItemId)

    if (!existingItem) return

    if (quantity <= 0) {
      setCart((prev) => {
        const safePrev = normalizeCartData(prev)
        const itemToRemove = safePrev.find((i) => i.id === resolvedItemId)
        if (itemToRemove && sourcePosition && productInfo) {
          // Set last remove event for animation
          setLastRemoveEvent({
            product: {
              id: productInfo.id || itemToRemove.id,
              name: productInfo.name || itemToRemove.name,
              imageUrl: productInfo.imageUrl || productInfo.image || itemToRemove.image || itemToRemove.imageUrl,
              moduleType: productInfo.moduleType || itemToRemove.moduleType || undefined,
            },
            sourcePosition,
          })
          // Clear after animation completes
          setTimeout(() => setLastRemoveEvent(null), 1500)
        }
        return safePrev.filter((i) => i.id !== resolvedItemId)
      })
      if (pendingQuantitiesRef.current[resolvedItemId]) {
        delete pendingQuantitiesRef.current[resolvedItemId]
      }
      return
    }

    if (quantity <= existingItem.quantity) {
      setCart((prev) => {
        const safePrev = normalizeCartData(prev)
        const existing = safePrev.find((i) => i.id === resolvedItemId)
        if (existing && quantity < existing.quantity && sourcePosition && productInfo) {
          // Set last remove event for animation when decreasing quantity
          setLastRemoveEvent({
            product: {
              id: productInfo.id || existing.id,
              name: productInfo.name || existing.name,
              imageUrl: productInfo.imageUrl || productInfo.image || existing.image || existing.imageUrl,
              moduleType: productInfo.moduleType || existing.moduleType || undefined,
            },
            sourcePosition,
          })
          // Clear after animation completes
          setTimeout(() => setLastRemoveEvent(null), 1500)
        }
        return safePrev.map((i) => (i.id === resolvedItemId ? { ...i, quantity } : i))
      })
      pendingQuantitiesRef.current[resolvedItemId] = quantity
      return
    }

    // Increasing quantity!
    const baseItemId = existingItem.itemId || existingItem.productId || existingItem.id
    const moduleType = existingItem.moduleType || existingItem.category || undefined

    const pendingKey = resolvedItemId
    const currentPending = pendingQuantitiesRef.current[pendingKey] || 0
    const nextPending = Math.max(quantity, currentPending)
    pendingQuantitiesRef.current[pendingKey] = nextPending

    try {
      const stockInfo = await checkStock(baseItemId, moduleType)

      if (!stockInfo || !stockInfo.isAvailable || stockInfo.stock <= 0) {
        toast.error("❌ This item is currently out of stock.")
        pendingQuantitiesRef.current[pendingKey] = existingItem.quantity
        return
      }

      if (nextPending > stockInfo.stock) {
        toast.warning(`⚠️ Only ${stockInfo.stock} items are available in stock.`)
        pendingQuantitiesRef.current[pendingKey] = existingItem.quantity
        return
      }

      setCart((prev) => {
        const safePrev = normalizeCartData(prev)
        return safePrev.map((i) => (i.id === resolvedItemId ? { ...i, quantity } : i))
      })
    } catch (err) {
      console.error(err)
      pendingQuantitiesRef.current[pendingKey] = existingItem.quantity
    }
  }

  const getCartCount = () =>
    normalizeCartData(cart).reduce((total, item) => total + (item.quantity || 0), 0)

  const isInCart = (itemId, variantId = "") => {
    const safeCart = normalizeCartData(cart)
    const resolvedItemId = resolveCartEntryId(safeCart, itemId, variantId)
    return safeCart.some((i) => i.id === resolvedItemId)
  }

  const getCartItem = (itemId, variantId = "") => {
    const safeCart = normalizeCartData(cart)
    const resolvedItemId = resolveCartEntryId(safeCart, itemId, variantId)
    return safeCart.find((i) => i.id === resolvedItemId) || null
  }

  const clearCart = () => {
    setCart([])
    pendingQuantitiesRef.current = {}
  }

  const replaceCart = (items) => {
    const normalizedItems = normalizeCartData(items).filter((item) => {
      const quantity = Number(item?.quantity)
      if (!item?.id || !Number.isFinite(quantity) || quantity <= 0) return false;
      // Grocery and accessories items don't need a restaurantId
      const moduleType = item?.moduleType || item?.category || undefined;
      if (moduleType === 'grocery' || moduleType === 'accessories') return true;
      // Food items need at least a restaurantId or restaurant name
      return !!(item?.restaurantId || item?.restaurant);
    })

    setCart(normalizedItems)
    pendingQuantitiesRef.current = {}
    return { ok: true, count: normalizedItems.length }
  }

  // Clean cart to remove items from different restaurants
  // Keeps only items from the specified restaurant
  const cleanCartForRestaurant = (restaurantId, restaurantName) => {
    setCart((prev) => {
      const safePrev = normalizeCartData(prev)
      if (safePrev.length === 0) return safePrev;
      
      // Normalize restaurant name for comparison
      const normalizeName = (name) => name ? name.trim().toLowerCase() : '';
      const targetRestaurantNameNormalized = normalizeName(restaurantName);
      
      // Filter cart to keep only items from the target restaurant
      const cleanedCart = safePrev.filter((item) => {
        const itemRestaurantId = item?.restaurantId;
        const itemRestaurantName = item?.restaurant;
        const itemRestaurantNameNormalized = normalizeName(itemRestaurantName);
        
        // Check by restaurant name first (more reliable)
        if (targetRestaurantNameNormalized && itemRestaurantNameNormalized) {
          return itemRestaurantNameNormalized === targetRestaurantNameNormalized;
        }
        // Fallback to ID comparison
        if (restaurantId && itemRestaurantId) {
          return itemRestaurantId === restaurantId || 
                 itemRestaurantId === restaurantId.toString() ||
                 itemRestaurantId.toString() === restaurantId;
        }
        // If no match, remove item
        return false;
      });
      
      if (cleanedCart.length !== safePrev.length) {
        debugWarn('🧹 Cleaned cart: Removed items from different restaurants', {
          before: safePrev.length,
          after: cleanedCart.length,
          removed: safePrev.length - cleanedCart.length
        });
      }
      
      return cleanedCart;
    });
  }

  // Validate and clean cart on mount/load to prevent multiple restaurant items
  // This runs only once on initial load to clean up any corrupted cart data from localStorage
  useEffect(() => {
    const safeCart = normalizeCartData(cart)
    if (safeCart.length !== cart.length) {
      setCart(safeCart)
      return
    }
    // Only validate food items
    const foodItems = safeCart.filter(item => item.moduleType !== 'grocery');
    if (foodItems.length === 0) return;
    
    // Get unique restaurant IDs and names from food items only
    const restaurantIds = foodItems.map(item => item.restaurantId).filter(Boolean);
    const restaurantNames = foodItems.map(item => item.restaurant).filter(Boolean);
    const uniqueRestaurantIds = [...new Set(restaurantIds)];
    const uniqueRestaurantNames = [...new Set(restaurantNames)];
    
    // Normalize restaurant names for comparison
    const normalizeName = (name) => name ? name.trim().toLowerCase() : '';
    const uniqueRestaurantNamesNormalized = uniqueRestaurantNames.map(normalizeName);
    const uniqueRestaurantNamesSet = new Set(uniqueRestaurantNamesNormalized);
    
    // Check if cart has food items from multiple restaurants
    if (uniqueRestaurantIds.length > 1 || uniqueRestaurantNamesSet.size > 1) {
      debugWarn('⚠️ Cart contains food items from multiple restaurants. Cleaning cart...', {
        restaurantIds: uniqueRestaurantIds,
        restaurantNames: uniqueRestaurantNames
      });
      
      // Keep items from the first restaurant (most recent or first in cart)
      const firstRestaurantId = uniqueRestaurantIds[0];
      const firstRestaurantName = uniqueRestaurantNames[0];
      
      setCart((prev) => {
        const safePrev = normalizeCartData(prev)
        const normalizeName = (name) => name ? name.trim().toLowerCase() : '';
        const firstRestaurantNameNormalized = normalizeName(firstRestaurantName);
        
        return safePrev.filter((item) => {
          if (item.moduleType === 'grocery') return true; // keep all grocery items
          
          const itemRestaurantId = item?.restaurantId;
          const itemRestaurantName = item?.restaurant;
          const itemRestaurantNameNormalized = normalizeName(itemRestaurantName);
          
          // Check by restaurant name first
          if (firstRestaurantNameNormalized && itemRestaurantNameNormalized) {
            return itemRestaurantNameNormalized === firstRestaurantNameNormalized;
          }
          // Fallback to ID comparison
          if (firstRestaurantId && itemRestaurantId) {
            return itemRestaurantId === firstRestaurantId || 
                   itemRestaurantId === firstRestaurantId.toString() ||
                   itemRestaurantId.toString() === firstRestaurantId;
          }
          return false;
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // Only run once on mount to clean up localStorage data

  // Transform cart to match AddToCartAnimation expected structure
  const cartForAnimation = useMemo(() => {
    const safeCart = normalizeCartData(cart)
    const items = safeCart.map(item => ({
      product: {
        id: item.id,
        name: item.name,
        imageUrl: item.image || item.imageUrl,
      },
      quantity: item.quantity || 1,
      moduleType: item.moduleType || undefined,
      category: item.category || undefined,
    }))
    
    const itemCount = safeCart.reduce((total, item) => total + (item.quantity || 0), 0)
    const total = safeCart.reduce((sum, item) => sum + (item.price || 0) * (item.quantity || 0), 0)
    
    return {
      items,
      itemCount,
      total,
    }
  }, [cart])

  const value = useMemo(
    () => ({
      _isProvider: true, // Flag to identify this is from the actual provider
      // Keep original cart array for backward compatibility
      cart,
      // Add animation-compatible structure
      items: cartForAnimation.items,
      itemCount: cartForAnimation.itemCount,
      total: cartForAnimation.total,
      lastAddEvent,
      lastRemoveEvent,
      addToCart,
      removeFromCart,
      updateQuantity,
      getCartCount,
      isInCart,
      getCartItem,
      clearCart,
      cleanCartForRestaurant,
      replaceCart,
    }),
    [cart, cartForAnimation, lastAddEvent, lastRemoveEvent]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)
  // Check if context is from the actual provider by checking the _isProvider flag
  if (!context || context._isProvider !== true) {
    // In development, log a warning but don't throw to prevent crashes
    if (process.env.NODE_ENV === 'development') {
      debugWarn('⚠️ useCart called outside CartProvider. Using default values.');
      debugWarn('💡 Make sure the component is rendered inside UserLayout which provides CartProvider.');
    }
    // Return default context instead of throwing
    return defaultCartContext
  }
  return context
}

