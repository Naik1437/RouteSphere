import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();
async function main() {
  const users = [
    {email:"dispatcher@routesphere.test",role:"DISPATCHER"},
    {email:"driver@routesphere.test",role:"DRIVER"},
    {email:"warehouse@routesphere.test",role:"WAREHOUSE_OPERATOR"},
    {email:"customer@routesphere.test",role:"CUSTOMER"},
    {email:"customer2@routesphere.test",role:"CUSTOMER"},
    {email:"fleet@routesphere.test",role:"FLEET_ADMIN"},
  ] as const;
  const passwordHash = await bcrypt.hash("RouteSphere-Demo-Only-2026!", 12);
  const warehouse = await prisma.warehouse.upsert({where:{code:"BLR-01"},update:{},create:{code:"BLR-01",name:"Bengaluru Demo Warehouse"}});
  const accounts = new Map<string,string>();
  for (const user of users) {
    const row = await prisma.user.upsert({where:{email:user.email},update:user.role === "WAREHOUSE_OPERATOR" ? {warehouseId:warehouse.id} : {},create:{...user,passwordHash,...(user.role === "WAREHOUSE_OPERATOR" ? {warehouseId:warehouse.id} : {})}});
    accounts.set(user.email,row.id);
  }
  await prisma.vehicle.upsert({where:{registration:"RS-DEMO-001"},update:{},create:{registration:"RS-DEMO-001",capacityKg:1200}});
  const reference="RS-DEMO-SHIP-001";
  await prisma.shipment.upsert({where:{reference},update:{warehouseId:warehouse.id},create:{reference,customerId:accounts.get("customer@routesphere.test")!,warehouseId:warehouse.id,weightKg:18,dueAt:new Date(Date.now()+24*60*60*1000),stops:{create:[{sequence:0,latitude:12.9716,longitude:77.5946,windowStart:new Date(Date.now()+30*60*1000),windowEnd:new Date(Date.now()+12*60*60*1000)}]}}});
}
main().finally(()=>prisma.$disconnect());
