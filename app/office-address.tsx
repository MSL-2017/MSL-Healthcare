export const officeAddress = {
  building: "Hickman Building, Runway East",
  street: "2 Whitechapel Road",
  city: "London",
  postcode: "E1 1EW",
  country: "GB",
};

export default function OfficeAddress() {
  return (
    <address>
      MSL<br />
      {officeAddress.building}<br />
      {officeAddress.street}<br />
      {officeAddress.city}, {officeAddress.postcode}
    </address>
  );
}
