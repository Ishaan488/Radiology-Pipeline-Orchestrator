import { db } from './connection';
import { patients, imagingOrders, scanners, radiologists } from './schema';

async function seed() {
  console.log('Seeding radiology database...');

  try {
    // 1. Clear existing generic seeded table data if any (simplistic approach for dev)
    await db.delete(radiologists);
    await db.delete(scanners);
    await db.delete(imagingOrders);
    await db.delete(patients);

    // 2. Seed Patients
    console.log('Seeding patients...');
    const p1 = await db.insert(patients).values({ name: 'John Doe', dob: '1980-05-15', phone: '555-0101', mrn: 'MRN-101' }).returning();
    const p2 = await db.insert(patients).values({ name: 'Jane Smith', dob: '1992-08-22', phone: '555-0102', mrn: 'MRN-102' }).returning();
    const p3 = await db.insert(patients).values({ name: 'Robert Johnson', dob: '1965-03-10', phone: '555-0103', mrn: 'MRN-103' }).returning();
    const p4 = await db.insert(patients).values({ name: 'Mary Williams', dob: '2001-11-30', phone: '555-0104', mrn: 'MRN-104' }).returning();

    // 3. Seed Scanners
    console.log('Seeding scanners...');
    await db.insert(scanners).values([
      { id: 'CT-1', name: 'Emergency CT Head/Neck', modality: 'CT', location: 'ED Tower 1', status: 'online', capabilities: { slices: 64, cardiac: false, bariatric: true } },
      { id: 'CT-2', name: 'High-Res Cardiac CT', modality: 'CT', location: 'Main Imaging Wing', status: 'online', capabilities: { slices: 256, cardiac: true, bariatric: false } },
      { id: 'MRI-1', name: 'Open MRI 1.5T', modality: 'MRI', location: 'Outpatient Plaza', status: 'online', capabilities: { strength: '1.5T', open: true } },
      { id: 'MRI-2', name: 'Neuro MRI 3T', modality: 'MRI', location: 'Neuro Wing', status: 'online', capabilities: { strength: '3T', open: false, functional: true } },
      { id: 'XR-1', name: 'Digital X-Ray', modality: 'XRAY', location: 'Urgent Care', status: 'online', capabilities: { portable: false } },
    ]);

    // 4. Seed Radiologists
    console.log('Seeding radiologists...');
    await db.insert(radiologists).values([
      { name: 'Dr. Sarah Chen', subspecialty: 'Neuroradiology', currentLoad: 2 },
      { name: 'Dr. Michael Roberts', subspecialty: 'Musculoskeletal', currentLoad: 5 },
      { name: 'Dr. Emily Taylor', subspecialty: 'Cardiothoracic', currentLoad: 1 },
      { name: 'Dr. James Wilson', subspecialty: 'General', currentLoad: 8 },
      { name: 'Dr. Anita Desai', subspecialty: 'Emergency', currentLoad: 0 },
    ]);

    // 5. Seed Imaging Orders
    console.log('Seeding imaging orders...');
    await db.insert(imagingOrders).values([
      { patientId: p1[0].id, orderingPhysician: 'Dr. Brown', modality: 'CT', bodyPart: 'Head', clinicalIndication: 'Severe headache, rule out bleed', priority: 'stat', status: 'pending', contrastRequired: 'no' },
      { patientId: p2[0].id, orderingPhysician: 'Dr. Green', modality: 'MRI', bodyPart: 'Knee', clinicalIndication: 'Suspected ACL tear', priority: 'routine', status: 'pending', contrastRequired: 'no' },
      { patientId: p3[0].id, orderingPhysician: 'Dr. White', modality: 'CT', bodyPart: 'Chest', clinicalIndication: 'Lung nodule follow-up', priority: 'urgent', status: 'pending', contrastRequired: 'yes' },
      { patientId: p4[0].id, orderingPhysician: 'Dr. Black', modality: 'XRAY', bodyPart: 'Chest', clinicalIndication: 'Cough and fever', priority: 'routine', status: 'pending', contrastRequired: 'no' },
    ]);

    console.log('Seeding complete.');
  } catch (error) {
    console.error('Error seeding database:', error);
  } finally {
    process.exit(0);
  }
}

seed();
