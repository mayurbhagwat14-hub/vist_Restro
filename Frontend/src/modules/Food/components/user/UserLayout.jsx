import { Outlet, useLocation } from "react-router-dom"
import { useEffect, useState, createContext, useContext, useRef, useCallback, Suspense } from "react"
import { ProfileProvider } from "@food/context/ProfileContext"
import { CartProvider } from "@food/context/CartContext"
import { OrdersProvider } from "@food/context/OrdersContext"
import ErrorBoundary from "@/components/ErrorBoundary"
import Loader from "@food/components/Loader"
const debugLog = (...args) => {}
const debugWarn = (...args) => {}
const debugError = (...args) => {}

import SearchOverlay from "./SearchOverlay"
import BottomNavigation from "./BottomNavigation"
import DesktopNavbar from "./DesktopNavbar"
import LocationSelectorOverlay from "./LocationSelectorOverlay"
import { useUserNotifications } from "../../hooks/useUserNotifications"

// Create SearchOverlay context with default value
const SearchOverlayContext = createContext({
  isSearchOpen: false,
  searchValue: "",
  isListening: false,
  setSearchValue: () => {
    debugWarn("SearchOverlayProvider not available")
  },
  openSearch: () => {
    debugWarn("SearchOverlayProvider not available")
  },
  closeSearch: () => { },
  startVoiceSearch: () => {
    debugWarn("SearchOverlayProvider not available")
  }
})

export function useSearchOverlay() {
  const context = useContext(SearchOverlayContext)
  // Always return context, even if provider is not available (will use default values)
  return context
}

function SearchOverlayProvider({ children }) {
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [searchValue, setSearchValue] = useState("")
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef(null)

  const openSearch = () => {
    setIsSearchOpen(true)
  }

  const closeSearch = () => {
    setIsSearchOpen(false)
    setSearchValue("")
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
  }

  const startVoiceSearch = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn("Voice search is not supported in this browser.");
      return;
    }

    // Stop existing if any
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setIsListening(true);
      setIsSearchOpen(true); 
    };

    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setSearchValue(transcript.trim());
      setIsListening(false);
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    try {
      recognition.start();
    } catch (err) {
      console.error("Failed to start recognition", err);
      setIsListening(false);
    }
  }, []);

  return (
    <SearchOverlayContext.Provider value={{ isSearchOpen, searchValue, setSearchValue, isListening, openSearch, closeSearch, startVoiceSearch }}>
      {children}
      {isSearchOpen && (
        <SearchOverlay
          isOpen={isSearchOpen}
          onClose={closeSearch}
          searchValue={searchValue}
          onSearchChange={setSearchValue}
          isListening={isListening}
          startVoiceSearch={startVoiceSearch}
        />
      )}
    </SearchOverlayContext.Provider>
  )
}

// Create LocationSelector context with default value
const LocationSelectorContext = createContext({
  isLocationSelectorOpen: false,
  openLocationSelector: () => {
    debugWarn("LocationSelectorProvider not available")
  },
  closeLocationSelector: () => { }
})

export function useLocationSelector() {
  const context = useContext(LocationSelectorContext)
  if (!context) {
    throw new Error("useLocationSelector must be used within LocationSelectorProvider")
  }
  return context
}

function LocationSelectorProvider({ children }) {
  const [isLocationSelectorOpen, setIsLocationSelectorOpen] = useState(false)

  const openLocationSelector = () => {
    setIsLocationSelectorOpen(true)
  }

  const closeLocationSelector = () => {
    setIsLocationSelectorOpen(false)
  }

  const value = {
    isLocationSelectorOpen,
    openLocationSelector,
    closeLocationSelector
  }

  return (
    <LocationSelectorContext.Provider value={value}>
      {children}
      {isLocationSelectorOpen && (
        <LocationSelectorOverlay
          isOpen={isLocationSelectorOpen}
          onClose={closeLocationSelector}
        />
      )}
    </LocationSelectorContext.Provider>
  )
}

export default function UserLayout() {
  const location = useLocation()

  useEffect(() => {
    // Reset scroll to top whenever location changes (pathname, search, or hash)
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [location.pathname, location.search, location.hash])

  useEffect(() => {
    const p = location.pathname
    // Do not track cart, checkout, address selector, select-address, or auth paths
    if (
      !p.includes("/cart") &&
      !p.includes("/auth") &&
      p !== "/food/user/cart" &&
      p !== "/food/user/cart/address-selector" &&
      p !== "/food/user/cart/checkout" &&
      p !== "/food/user/cart/select-address"
    ) {
      sessionStorage.setItem("food_last_browsed_page", p + location.search)
    }
  }, [location.pathname, location.search])

  useUserNotifications()

  // Note: Authentication checks and redirects are handled by ProtectedRoute components
  // UserLayout should not interfere with authentication redirects

  const path = location.pathname.startsWith("/food")
    ? location.pathname.substring(5) || "/"
    : location.pathname
  const normalizedPath =
    path.length > 1 ? path.replace(/\/+$/, "") : path

  // Auth pages, cart, checkout flows, and restaurant details/menu should not have bottom nav
  const isAuthPage = normalizedPath.includes("/auth")
  const isCartPage = normalizedPath.includes("/cart")
  const isCheckoutOrAddressPage =
    normalizedPath.includes("/checkout") ||
    normalizedPath.includes("/address-selector") ||
    normalizedPath.includes("/select-address")
  const isInvoicePage = normalizedPath.includes("/invoice")
  const isRestaurantDetailsPage =
    /\/restaurants\/[^/]+/.test(location.pathname) ||
    /\/restaurant\/[^/]+/.test(location.pathname) ||
    /\/restaurants\/[^/]+/.test(normalizedPath)

  // Bottom navigation shows ONLY on the main tab pages (Home, Menu/Categories, Orders list,
  // Profile). Every inner page (order details, profile sub-pages, wallet, notifications,
  // restaurant, cart, checkout, auth...) hides it and relies on its own back button.
  const BOTTOM_NAV_PAGES = new Set([
    "/",
    "/user",
    "/user/categories",
    "/user/orders",
    "/user/profile",
    "/user/under-250",
    "/user/under-250/categories",
    "/user/accessories",
    "/user/accessories/categories",
    "/user/services",
    "/user/services/categories",
  ])
  const showBottomNav =
    BOTTOM_NAV_PAGES.has(normalizedPath) &&
    !isAuthPage &&
    !isCartPage &&
    !isCheckoutOrAddressPage &&
    !isInvoicePage &&
    !isRestaurantDetailsPage

  const isUnder250 = normalizedPath === "/under-250" || normalizedPath === "/user/under-250"

  // Desktop Navbar visibility rule (exclude auth, checkout, profile subpages, and orders pages)
  const isCartOrCheckoutPage =
    normalizedPath.includes("/cart") ||
    normalizedPath.includes("/checkout") ||
    normalizedPath.includes("/address")
  const isProfileSubpage =
    normalizedPath.startsWith("/profile/") ||
    normalizedPath.startsWith("/user/profile/") ||
    normalizedPath.startsWith("/orders") ||
    normalizedPath.startsWith("/user/orders") ||
    normalizedPath.startsWith("/wallet") ||
    normalizedPath.startsWith("/user/wallet") ||
    normalizedPath.startsWith("/notifications") ||
    normalizedPath.startsWith("/user/notifications") ||
    normalizedPath.startsWith("/notification") ||
    normalizedPath.startsWith("/user/notification") ||
    normalizedPath.startsWith("/complaints") ||
    normalizedPath.startsWith("/user/complaints")
  const isOffersPage =
    normalizedPath === "/offers" ||
    normalizedPath === "/user/offers" ||
    normalizedPath === "/food/user/offers"
  const isCategoriesPage =
    normalizedPath === "/categories" ||
    normalizedPath === "/user/categories" ||
    normalizedPath === "/food/user/categories" ||
    normalizedPath === "/under-250/categories" ||
    normalizedPath === "/user/under-250/categories" ||
    normalizedPath === "/food/user/under-250/categories" ||
    normalizedPath === "/accessories/categories" ||
    normalizedPath === "/user/accessories/categories" ||
    normalizedPath === "/food/user/accessories/categories"
  const showDesktopNavbar = !isAuthPage && !isCartOrCheckoutPage && !isProfileSubpage && !isOffersPage && !isCategoriesPage

  return (
    <div className={`min-h-screen ${isAuthPage ? "bg-[#F7EEDD]" : "bg-[#FAF5ED] dark:bg-[#120E0C] text-[#2C1810] dark:text-neutral-100"} transition-colors duration-200`}>
      <CartProvider>
        <ProfileProvider>
          <OrdersProvider>
            <SearchOverlayProvider>
              <LocationSelectorProvider>
                {/* <Navbar /> */}
                {/* Desktop Navbar - Hidden on mobile, visible on medium+ screens */}
                <div className="hidden md:block">
                  {showDesktopNavbar && <DesktopNavbar />}
                </div>
                <main className={`${showDesktopNavbar ? "md:pt-32" : ""} ${showBottomNav ? "pb-24 md:pb-0" : ""}`}>
                  <ErrorBoundary>
                    <Suspense
                      fallback={
                        <div className="p-8 flex items-center justify-center min-h-[50vh]">
                          <Loader />
                        </div>
                      }
                    >
                      <Outlet />
                    </Suspense>
                  </ErrorBoundary>
                </main>
                {showBottomNav && <BottomNavigation />}
              </LocationSelectorProvider>
            </SearchOverlayProvider>
          </OrdersProvider>
        </ProfileProvider>
      </CartProvider>
    </div>
  )
}
