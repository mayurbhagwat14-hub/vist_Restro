import React, { useEffect, useMemo, useState } from 'react';
import { adminAPI } from '@/services/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@food/components/ui/card';
import { Button } from '@food/components/ui/button';
import { Switch } from '@food/components/ui/switch';
import { Loader2, Save, ShoppingCart, ShoppingBag, Briefcase, Settings2, CreditCard } from 'lucide-react';
import { toast } from 'sonner';

const FEATURE_KEYS = {
    RESTAURANT_SUBSCRIPTION: 'restaurant_subscription',
    COD_CONTROL: 'cod_control',
    RAZORPAY_ONLINE_PAYMENT: 'razorpay_online_payment',
    ADMIN_ACCESS_SECTION: 'admin_access_section',
    ROOT_LANDING_AND_UNREGISTERED_CONTROL: 'root_landing_and_unregistered_control',
    MODULE_GROCERY: 'module_grocery',
    MODULE_ACCESSORIES: 'module_accessories',
    MODULE_SERVICES: 'module_services'
};

export default function FeatureSettings() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [features, setFeatures] = useState([]);
    const [updatingKeys, setUpdatingKeys] = useState({});

    const restaurantSubscription = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.RESTAURANT_SUBSCRIPTION) || null,
        [features]
    );

    const codControl = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.COD_CONTROL) || null,
        [features]
    );

    const razorpayOnlinePayment = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.RAZORPAY_ONLINE_PAYMENT) || null,
        [features]
    );

    const adminAccessSection = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.ADMIN_ACCESS_SECTION) || null,
        [features]
    );

    const rootLandingAndUnregisteredControl = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.ROOT_LANDING_AND_UNREGISTERED_CONTROL) || null,
        [features]
    );

    const moduleGrocery = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.MODULE_GROCERY) || null,
        [features]
    );

    const moduleAccessories = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.MODULE_ACCESSORIES) || null,
        [features]
    );

    const moduleServices = useMemo(
        () => features.find((item) => item.key === FEATURE_KEYS.MODULE_SERVICES) || null,
        [features]
    );

    useEffect(() => {
        const load = async () => {
            try {
                setLoading(true);
                const res = await adminAPI.getFeatureSettings();
                const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
                setFeatures(rows);
            } catch (error) {
                toast.error('Failed to load feature settings.');
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    const setToggle = async (key, checked) => {
        // Optimistic UI update
        setFeatures((prev) =>
            prev.map((row) =>
                row.key === key ? { ...row, isEnabled: Boolean(checked) } : row
            )
        );
        setUpdatingKeys((prev) => ({ ...prev, [key]: true }));

        try {
            await adminAPI.updateFeatureSetting(key, { isEnabled: Boolean(checked) });

            // Sync with local storage for instant multi-tab sync
            try {
                const currentCache = JSON.parse(localStorage.getItem('app_module_settings_cache_v1') || '{}');
                if (key === FEATURE_KEYS.MODULE_GROCERY) currentCache.grocery = Boolean(checked);
                if (key === FEATURE_KEYS.MODULE_ACCESSORIES) currentCache.accessories = Boolean(checked);
                if (key === FEATURE_KEYS.MODULE_SERVICES) currentCache.services = Boolean(checked);
                localStorage.setItem('app_module_settings_cache_v1', JSON.stringify(currentCache));
            } catch {}

            window.dispatchEvent(new CustomEvent('adminFeatureSettingUpdated', {
                detail: {
                    key,
                    isEnabled: Boolean(checked)
                }
            }));

            const featureObj = features.find(f => f.key === key);
            const title = featureObj?.name || 'Setting';
            toast.success(`${title} ${checked ? 'enabled' : 'disabled'}`);
        } catch (error) {
            // Revert state on failure
            setFeatures((prev) =>
                prev.map((row) =>
                    row.key === key ? { ...row, isEnabled: !checked } : row
                )
            );
            toast.error(error?.response?.data?.message || 'Failed to update setting.');
        } finally {
            setUpdatingKeys((prev) => ({ ...prev, [key]: false }));
        }
    };

    const handleSave = async () => {
        const updates = [
            restaurantSubscription,
            codControl,
            razorpayOnlinePayment,
            adminAccessSection,
            rootLandingAndUnregisteredControl,
            moduleGrocery,
            moduleAccessories,
            moduleServices
        ].filter(Boolean);

        if (updates.length === 0) return;
        try {
            setSaving(true);
            await Promise.all(
                updates.map((feature) =>
                    adminAPI.updateFeatureSetting(feature.key, {
                        isEnabled: Boolean(feature.isEnabled)
                    })
                )
            );
            updates.forEach((feature) => {
                window.dispatchEvent(new CustomEvent('adminFeatureSettingUpdated', {
                    detail: {
                        key: feature.key,
                        isEnabled: Boolean(feature.isEnabled)
                    }
                }));
            });
            toast.success('All settings saved successfully.');
        } catch (error) {
            toast.error(error?.response?.data?.message || 'Failed to update feature setting.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex h-[320px] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="p-6 max-w-4xl mx-auto space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Feature Settings</h1>
                <p className="text-sm text-gray-500 mt-1">Manage platform feature toggles in real-time.</p>
            </div>

            {/* PLATFORM FEATURES SECTION */}
            <div className="space-y-4">
                <h2 className="text-base font-bold text-gray-900 dark:text-white">Platform Controls</h2>

                <Card className="border-slate-200 dark:border-zinc-800">
                    <CardHeader>
                        <div className="flex items-center gap-2">
                            <CreditCard className="w-4 h-4 text-[#5C381E]" />
                            <CardTitle className="text-lg">Online Payment (Razorpay)</CardTitle>
                        </div>
                        <CardDescription>
                            Controls whether Online Payment (Razorpay) option is visible to users while placing an order.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex items-center justify-between gap-4">
                        <div className="text-sm text-gray-700 dark:text-gray-300">
                            {razorpayOnlinePayment?.isEnabled
                                ? 'Enabled: Online Payment (Razorpay) option is visible at checkout'
                                : 'Disabled: Online Payment (Razorpay) option is hidden at checkout'}
                        </div>
                        <Switch
                            checked={Boolean(razorpayOnlinePayment?.isEnabled)}
                            disabled={Boolean(updatingKeys[FEATURE_KEYS.RAZORPAY_ONLINE_PAYMENT])}
                            onCheckedChange={(checked) => setToggle(FEATURE_KEYS.RAZORPAY_ONLINE_PAYMENT, checked)}
                        />
                    </CardContent>
                </Card>

                <Card className="border-slate-200 dark:border-zinc-800">
                    <CardHeader>
                        <CardTitle className="text-lg">Cash On Delivery (COD)</CardTitle>
                        <CardDescription>
                            Controls COD visibility on user checkout and delivery cash-limit related sections in delivery/admin panels.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex items-center justify-between gap-4">
                        <div className="text-sm text-gray-700 dark:text-gray-300">
                            {codControl?.isEnabled
                                ? 'Enabled: COD and cash-limit sections are visible'
                                : 'Disabled: COD and cash-limit sections are hidden'}
                        </div>
                        <Switch
                            checked={Boolean(codControl?.isEnabled)}
                            disabled={Boolean(updatingKeys[FEATURE_KEYS.COD_CONTROL])}
                            onCheckedChange={(checked) => setToggle(FEATURE_KEYS.COD_CONTROL, checked)}
                        />
                    </CardContent>
                </Card>

                <Card className="border-slate-200 dark:border-zinc-800">
                    <CardHeader>
                        <CardTitle className="text-lg">Admin Access Section</CardTitle>
                        <CardDescription>
                            Controls visibility of the Admin Access sidebar section, including Sub Admin List.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex items-center justify-between gap-4">
                        <div className="text-sm text-gray-700 dark:text-gray-300">
                            {adminAccessSection?.isEnabled
                                ? 'Enabled: Admin Access section is visible'
                                : 'Disabled: Admin Access section is hidden'}
                        </div>
                        <Switch
                            checked={Boolean(adminAccessSection?.isEnabled)}
                            disabled={Boolean(updatingKeys[FEATURE_KEYS.ADMIN_ACCESS_SECTION])}
                            onCheckedChange={(checked) => setToggle(FEATURE_KEYS.ADMIN_ACCESS_SECTION, checked)}
                        />
                    </CardContent>
                </Card>

                <Card className="border-slate-200 dark:border-zinc-800">
                    <CardHeader>
                        <CardTitle className="text-lg">Root Landing & Unregistered Restaurants</CardTitle>
                        <CardDescription>
                            Controls root URL and Unregistered Restaurants visibility. OFF redirects root (/) to /food/user and hides Unregistered Restaurants.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex items-center justify-between gap-4">
                        <div className="text-sm text-gray-700 dark:text-gray-300">
                            {rootLandingAndUnregisteredControl?.isEnabled
                                ? 'Enabled: root opens Landing Page and Unregistered Restaurants is visible'
                                : 'Disabled: root redirects to /food/user and Unregistered Restaurants is hidden'}
                        </div>
                        <Switch
                            checked={Boolean(rootLandingAndUnregisteredControl?.isEnabled)}
                            disabled={Boolean(updatingKeys[FEATURE_KEYS.ROOT_LANDING_AND_UNREGISTERED_CONTROL])}
                            onCheckedChange={(checked) => setToggle(FEATURE_KEYS.ROOT_LANDING_AND_UNREGISTERED_CONTROL, checked)}
                        />
                    </CardContent>
                </Card>
            </div>

            <div className="flex justify-end pt-2">
                <Button 
                    onClick={handleSave} 
                    disabled={saving}
                    className="bg-[#5C381E] hover:bg-[#482A14] text-white px-6 font-semibold"
                >
                    {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                    Save Changes
                </Button>
            </div>
        </div>
    );
}
