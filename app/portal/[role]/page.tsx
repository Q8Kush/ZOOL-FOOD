import PortalClient from "./PortalClient";

export default async function PortalPage({params}:{params:Promise<{role:string}>}) {
  const {role}=await params;
  return <PortalClient role={role}/>;
}
