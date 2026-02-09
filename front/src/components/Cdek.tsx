import type {
  CdekSelectedAddress,
  CdekSelectedDeliveryMode,
  CdekSelectedTariff,
} from "@/types";
import { ensureCdekWidgetReady } from "@/utils/cdekWidgetLoader";
import { useEffect, useRef, useState } from "react";

export const Cdek = () => {
  const [pickupPointAddress, setPickupPointAddress] = useState("");
  const [widgetReady, setWidgetReady] = useState(false);

  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryPrice, setDeliveryPrice] = useState<number>(0);
  const [deliveryTariff, setDeliveryTariff] = useState("");

  const widgetInitializedRef = useRef(false);
  const isMountedRef = useRef(true);

  const [userLocation, setUserLocation] = useState<[number, number] | null>(
    null,
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    getUserLocation()
      .then((position) => {
        const { latitude, longitude } = position.coords;
        setUserLocation([longitude, latitude]);
      })
      .catch((error) => {
        console.error(
          "Error getting user location. Fallback to Moscow Kremlin:",
          error,
        );
        setUserLocation([37.617664, 55.752121]);
      });
  }, []);

  useEffect(() => {
    if (!userLocation || widgetInitializedRef.current) return;

    let cancelled = false;

    const servicePath =
      import.meta.env.VITE_CDEK_SERVICE_PATH?.trim() || `/cdek-service`;

    (async () => {
      await ensureCdekWidgetReady();
      if (cancelled) return;
      if (!window.CDEKWidget) return;

      new window.CDEKWidget({
        from: {
          country_code: "RU",
          city: "Видное",
          postal_code: 142701,
          code: 1100,
          address: "ул. Советская, 10/1",
        },
        canChoose: true,
        hideFilters: {
          have_cashless: false,
          have_cash: false,
          is_dressing_room: false,
          type: false,
        },
        hideDeliveryOptions: {
          office: false,
          door: true,
        },
        defaultLocation: userLocation,
        goods: [
          {
            width: 20,
            height: 10,
            length: 20,
            weight: 0.5,
          },
        ],
        root: "cdek-map",
        apiKey: import.meta.env.VITE_YANDEX_MAPS_API_KEY,
        servicePath,
        lang: "rus",
        currency: "RUB",
        tariffs: {
          office: [234, 136],
        },
        onReady() {
          if (!isMountedRef.current) return;
          setWidgetReady(true);
        },
        onChoose(
          mode: CdekSelectedDeliveryMode,
          tariff: CdekSelectedTariff,
          office: CdekSelectedAddress,
        ) {
          void mode;
          const address = `${office.city} ${office.address}`;
          const tariffText = `${tariff.tariff_description} ${tariff.tariff_name}`;

          setDeliveryPrice(tariff.delivery_sum);
          setPickupPointAddress(address);
          setDeliveryAddress(address);
          setDeliveryTariff(tariffText);
          handleSelectPickupPoint(address, tariff.delivery_sum, tariffText);
        },
        onCalculate(obj: unknown) {
          console.log("[Widget] onCalculate", obj);
        },
      });

      widgetInitializedRef.current = true;
    })().catch((e) => {
      console.error(e);
    });

    return () => {
      console.log("widget clean up");
      cancelled = true;
    };
  }, [userLocation]);

  return (
    <div className="h-full relative flex flex-col" defaultValue="delivery">
      <div className="h-full">
        <div id="cdek-tab" className="relative flex flex-col p-0 h-full">
          <div id="cdek-map" className={!widgetReady ? "hidden" : "h-full"} />

          {!widgetReady && <WidgetLoadingState />}
        </div>
      </div>

      {pickupPointAddress && (
        <div>
          <span className="font-mono">Выбранный пункт: </span>
          <span className="font-mono">{pickupPointAddress}</span>
        </div>
      )}

      <div className="sr-only" aria-hidden="true">
        {deliveryAddress} {deliveryPrice} {deliveryTariff}
      </div>
    </div>
  );
};

const WidgetLoadingState = () => {
  return (
    <div className="h-full flex flex-col items-center justify-center">
      Loading...
    </div>
  );
};

const handleSelectPickupPoint = (
  address: string,
  price: number,
  tariff: string,
) => {
  console.log("Pickup point selected");
  console.log("Address:", address);
  console.log("Price:", price);
  console.log("Tariff:", tariff);
};

const getUserLocation = (): Promise<GeolocationPosition> => {
  return new Promise((resolve, reject) => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(resolve, reject);
    } else {
      reject(new Error("Geolocation is not supported by this browser."));
    }
  });
};
