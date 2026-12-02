import EnquiryPage from "../enquiry-page";
import {pageMeta} from "../metadata";
import {specialties} from "../specialties";
export const metadata=pageMeta("Candidate registration","Register your interest in UK nursing and healthcare work. Share your experience, availability and preferred location with the MSL Healthcare recruitment team.","/register");
export default async function Page({searchParams}:{searchParams:Promise<{specialty?:string | string[]}>}){
 const selected=(await searchParams).specialty;
 return <EnquiryPage kind="register" initialSpecialty={typeof selected==="string" && specialties.includes(selected)?selected:""}/>
}
