import { useState, useEffect, useCallback } from "react"
import { useNavigate } from "react-router-dom"
import { ArrowLeft } from "lucide-react"
import VistAuthHero from "@delivery/components/VistAuthHero"
import useDeliveryOnboardingExitGuard from "../../hooks/useDeliveryOnboardingExitGuard"
import OnboardingExitModal from "@/shared/components/OnboardingExitModal"
import { hasDeliveryStep1Progress, getAllSignupDocumentsFromDB } from "../../utils/deliveryOnboardingStorage"
import { EMAIL_REGEX } from "@/shared/utils/emailValidation"
import { prefetchModuleFcmToken } from "@delivery/utils/deliveryPush"
const debugLog = (...args) => {}
const debugWarn = (...args) => {}
const debugError = (...args) => {}


export default function SignupStep1() {
  const navigate = useNavigate()
  const [formData, setFormData] = useState(() => {
    const saved = sessionStorage.getItem("deliverySignupDetails")
    const base = {
      name: "",
      phone: "",
      countryCode: "+91",
      ref: "",
      email: "",
      address: "",
      city: "",
      state: "",
      vehicleType: "bike",
      vehicleName: "",
      vehicleNumber: "",
      drivingLicenseNumber: "",
      panNumber: "",
      aadharNumber: ""
    }
    if (saved) {
      try {
        return { ...base, ...JSON.parse(saved) }
      } catch (e) {
        debugError("Error parsing saved details:", e)
      }
    }
    return base
  })
  const [errors, setErrors] = useState({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  const hasUnsavedProgress = useCallback(
    () => hasDeliveryStep1Progress(formData),
    [formData],
  )

  const { showExitModal, handleBack, handleStay, handleExit } = useDeliveryOnboardingExitGuard(
    "details",
    hasUnsavedProgress,
  )

  useEffect(() => {
    prefetchModuleFcmToken("delivery")
    void import("./SignupStep2")
    void getAllSignupDocumentsFromDB().catch(() => {})
  }, [])

  const sanitizeLocationValue = (value) =>
    value.replace(/[^A-Za-z\s.-]/g, "").replace(/\s{2,}/g, " ")

  const sanitizeNameValue = (value) =>
    value.replace(/[^A-Za-z\s]/g, "").replace(/\s{2,}/g, " ")

  const isValidLocationValue = (value) =>
    /^[A-Za-z][A-Za-z\s.-]*[A-Za-z.]$/.test(value.trim())

  const isValidNameValue = (value) =>
    /^[A-Za-z][A-Za-z\s]*[A-Za-z]$/.test(value.trim())

  const isValidEmailValue = (value) => {
    const normalizedValue = value.trim()
    return EMAIL_REGEX.test(normalizedValue)
  }

  const sanitizeEmailValue = (value) =>
    value.replace(/\s/g, "").toLowerCase()

  // Save data to session storage whenever formData changes
  useEffect(() => {
    sessionStorage.setItem("deliverySignupDetails", JSON.stringify(formData))
  }, [formData])

  const handleChange = (e) => {
    const { name, value } = e.target
    let updatedValue = value

    // Auto-uppercase for Vehicle, DL and PAN numbers
    if (name === "vehicleNumber" || name === "panNumber" || name === "drivingLicenseNumber") {
      updatedValue = value.toUpperCase()
    }

    if (name === "name") {
      updatedValue = sanitizeNameValue(value)
    }

    if (name === "vehicleNumber") {
      // Strip spaces/hyphens etc. so "MH 12 AB 1234" becomes "MH12AB1234"
      updatedValue = updatedValue.replace(/[^A-Z0-9]/g, "").slice(0, 11)
    }

    if (name === "drivingLicenseNumber") {
      updatedValue = updatedValue.replace(/[^A-Z0-9]/g, "").slice(0, 15)
    }

    if (name === "panNumber") {
      updatedValue = updatedValue.replace(/[^A-Z0-9]/g, "").slice(0, 10)
    }

    // Restrict Aadhaar to numeric only
    if (name === "aadharNumber") {
      updatedValue = value.replace(/\D/g, "").slice(0, 12)
    }

    if (name === "city" || name === "state") {
      updatedValue = sanitizeLocationValue(value)
    }

    if (name === "email") {
      updatedValue = sanitizeEmailValue(value)
      // Real-time validation for email
      if (updatedValue && !isValidEmailValue(updatedValue)) {
        setErrors(prev => ({ ...prev, email: "Please enter a valid email address (e.g., aaa@gmail.com)" }))
      } else if (!updatedValue) {
        setErrors(prev => ({ ...prev, email: "Email is required" }))
      } else {
        setErrors(prev => ({ ...prev, email: "" }))
      }
    }

    setFormData(prev => ({
      ...prev,
      [name]: updatedValue
    }))
    // Clear error for this field (except email which we handled above)
    if (name !== "email" && errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ""
      }))
    }
  }

  const validate = () => {
    const newErrors = {}

    if (!formData.name.trim()) {
      newErrors.name = "Name is required"
    } else if (!isValidNameValue(formData.name)) {
      newErrors.name = "Name can contain letters only"
    }

    if (!formData.email.trim()) {
      newErrors.email = "Email is required"
    } else if (!isValidEmailValue(formData.email)) {
      newErrors.email = "Please enter a valid email address (e.g., aaa@gmail.com)"
    }

    if (!formData.address.trim()) {
      newErrors.address = "Address is required"
    }

    if (!formData.city.trim()) {
      newErrors.city = "City is required"
    } else if (!isValidLocationValue(formData.city)) {
      newErrors.city = "City can contain letters only"
    }

    if (!formData.state.trim()) {
      newErrors.state = "State is required"
    } else if (!isValidLocationValue(formData.state)) {
      newErrors.state = "State can contain letters only"
    }

    if (!formData.vehicleNumber.trim()) {
      newErrors.vehicleNumber = "Vehicle number is required"
    } else if (
      !/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/.test(formData.vehicleNumber) &&
      !/^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/.test(formData.vehicleNumber)
    ) {
      newErrors.vehicleNumber = "Invalid Indian vehicle number format (e.g., MH12AB1234)"
    }

    if (!formData.drivingLicenseNumber.trim()) {
      newErrors.drivingLicenseNumber = "Driving license number is required"
    } else if (!/^[A-Z]{2}[0-9]{2}[0-9]{4}[0-9]{7}$/.test(formData.drivingLicenseNumber)) {
      newErrors.drivingLicenseNumber = "Invalid DL format (e.g., MH1220110012345)"
    }

    if (!formData.panNumber.trim()) {
      newErrors.panNumber = "PAN number is required"
    } else if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(formData.panNumber)) {
      newErrors.panNumber = "Invalid PAN format (e.g., ABCDE1234F)"
    }

    if (!formData.aadharNumber.trim()) {
      newErrors.aadharNumber = "Aadhar number is required"
    } else if (!/^\d{12}$/.test(formData.aadharNumber.replace(/\s/g, ""))) {
      newErrors.aadharNumber = "Aadhar number must be 12 digits"
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (!validate()) {
      return
    }

    setIsSubmitting(true)

    try {
      const details = {
        name: formData.name.trim(),
        phone: String(formData.phone || "").replace(/\D/g, "").slice(0, 15),
        countryCode: formData.countryCode || "+91",
        ref: String(formData.ref || "").trim() || "",
        email: formData.email?.trim() || "",
        address: formData.address.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        vehicleType: formData.vehicleType || "bike",
        vehicleName: formData.vehicleName?.trim() || "",
        vehicleNumber: formData.vehicleNumber.trim(),
        drivingLicenseNumber: formData.drivingLicenseNumber.trim().toUpperCase(),
        panNumber: formData.panNumber.trim().toUpperCase(),
        aadharNumber: formData.aadharNumber.replace(/\s/g, "")
      }
      sessionStorage.setItem("deliverySignupDetails", JSON.stringify(details))
      navigate("/food/delivery/signup/documents")
    } catch (error) {
      debugError("Error saving details:", error)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#F6EBD7] flex justify-center vist-onboarding" style={{ fontFamily: "'Outfit', sans-serif" }}>
      <div className="w-full max-w-[460px] min-h-screen bg-[#F6EBD7] relative overflow-hidden pb-8">
      <VistAuthHero
        compact
        onBack={handleBack}
        title="Complete Your Profile"
        subtitle="Step 1 of 2 · Share your basic details to join as a VISIT delivery partner."
      />

      {/* Content */}
      <div className="relative z-10 px-6 pt-5">

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Full Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              inputMode="text"
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.name ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="Enter your full name"
            />
            {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name}</p>}
          </div>

          {/* Email */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Email <span className="text-red-500">*</span>
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="email"
              inputMode="email"
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.email ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="Enter your email"
            />
            {errors.email && <p className="text-red-500 text-sm mt-1">{errors.email}</p>}
          </div>

          {/* Address */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Address <span className="text-red-500">*</span>
            </label>
            <textarea
              name="address"
              value={formData.address}
              onChange={handleChange}
              rows={3}
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.address ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="Enter your address"
            />
            {errors.address && <p className="text-red-500 text-sm mt-1">{errors.address}</p>}
          </div>

          {/* City and State */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
                City <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.city ? "border-red-500" : "border-[#E5DDD0]"
                  }`}
                placeholder="City"
              />
              {errors.city && <p className="text-red-500 text-sm mt-1">{errors.city}</p>}
            </div>
            <div>
              <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
                State <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="state"
                value={formData.state}
                onChange={handleChange}
                className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.state ? "border-red-500" : "border-[#E5DDD0]"
                  }`}
                placeholder="State"
              />
              {errors.state && <p className="text-red-500 text-sm mt-1">{errors.state}</p>}
            </div>
          </div>

          {/* Vehicle Type */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Vehicle Type <span className="text-red-500">*</span>
            </label>
            <select
              name="vehicleType"
              value={formData.vehicleType}
              onChange={handleChange}
              className="w-full px-4 py-3 border border-[#E5DDD0] rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13]"
            >
              <option value="bike">Bike</option>
              <option value="scooter">Scooter</option>
              <option value="bicycle">Bicycle</option>
              <option value="car">Car</option>
            </select>
          </div>

          {/* Vehicle Name */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Vehicle Name/Model (Optional)
            </label>
            <input
              type="text"
              name="vehicleName"
              value={formData.vehicleName}
              onChange={handleChange}
              className="w-full px-4 py-3 border border-[#E5DDD0] rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13]"
              placeholder="e.g., Honda Activa"
            />
          </div>

          {/* Vehicle Number */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Vehicle Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="vehicleNumber"
              value={formData.vehicleNumber}
              onChange={handleChange}
              autoCapitalize="characters"
              autoComplete="off"
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.vehicleNumber ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="e.g., MH12AB1234"
            />
            {errors.vehicleNumber && <p className="text-red-500 text-sm mt-1">{errors.vehicleNumber}</p>}
          </div>

          {/* Driving License Number */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Driving License Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="drivingLicenseNumber"
              value={formData.drivingLicenseNumber}
              onChange={handleChange}
              maxLength={15}
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] uppercase ${errors.drivingLicenseNumber ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="e.g., MH1220110012345"
            />
            {errors.drivingLicenseNumber && <p className="text-red-500 text-sm mt-1">{errors.drivingLicenseNumber}</p>}
          </div>

          {/* PAN Number */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              PAN Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="panNumber"
              value={formData.panNumber}
              onChange={handleChange}
              maxLength={10}
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] uppercase ${errors.panNumber ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="ABCDE1234F"
            />
            {errors.panNumber && <p className="text-red-500 text-sm mt-1">{errors.panNumber}</p>}
          </div>

          {/* Aadhar Number */}
          <div>
            <label className="block text-[12px] font-semibold uppercase tracking-wider text-[#8E7B6B] mb-1.5 pl-1">
              Aadhar Number <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="aadharNumber"
              value={formData.aadharNumber}
              onChange={handleChange}
              maxLength={12}
              inputMode="numeric"
              className={`w-full px-4 py-3 border rounded-2xl bg-white focus:outline-none focus:ring-2 focus:ring-[#6E3B13]/25 focus:border-[#6E3B13] ${errors.aadharNumber ? "border-red-500" : "border-[#E5DDD0]"
                }`}
              placeholder="123456789012"
            />
            {errors.aadharNumber && <p className="text-red-500 text-sm mt-1">{errors.aadharNumber}</p>}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting || !formData.email || !isValidEmailValue(formData.email) || Object.values(errors).some(error => error !== "")}
            className={`w-full py-4 rounded-full font-semibold text-white text-base transition-all mt-6 active:scale-[0.98] ${isSubmitting || !formData.email || !isValidEmailValue(formData.email) || Object.values(errors).some(error => error !== "")
              ? "bg-gray-400 cursor-not-allowed shadow-none"
              : "bg-gradient-to-r from-[#6E3B13] to-[#522807] hover:from-[#6E3B13] hover:to-[#3D210F] shadow-[0_8px_20px_rgba(110,59,19,0.3)]"
              }`}
          >
            {isSubmitting ? "Saving..." : "Continue"}
          </button>
        </form>
      </div>

      <OnboardingExitModal
        open={showExitModal}
        onStay={handleStay}
        onExit={handleExit}
        theme="delivery"
      />
      </div>
    </div>
  )
}


