// Removes data left over from the old demo imports (fake PrairieLearn and Gradescope assignments),
// syllabus dates and syllabi. Canvas data, real PrairieLearn/Gradescope imports (their ids start with
// "import:") and accounts are kept.
// Safe to run more than once. Uses the same database as the app (MONGODB_URI or the local one).
// Usage: npm run cleanup:demo
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import mongoose, { type Types } from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/db.ts';
import { Assignment, IMPORT_PLATFORMS, PLATFORMS } from '../src/models/Assignment.ts';
import { Connection } from '../src/models/Connection.ts';
import { Course } from '../src/models/Course.ts';
import { PlanBlock } from '../src/models/PlanBlock.ts';

async function main(): Promise<void> {
    await connectDatabase();
    try {
        const unsupported = { platform: { $nin: [...PLATFORMS] } };
        // Old demo rows for PrairieLearn/Gradescope share a platform name with real imports, but not their id format
        const demoImports = { platform: { $in: [...IMPORT_PLATFORMS] }, externalId: { $not: /^import:/ } };
        const connections = await Connection.deleteMany(unsupported);
        const assignments = await Assignment.deleteMany({ $or: [unsupported, demoImports] });

        const assignmentIds = (await Assignment.find().select('_id').lean()).map((a) => a._id);
        const planBlocks = await PlanBlock.deleteMany({ assignmentId: { $nin: assignmentIds } });

        const usedCourseIds: Types.ObjectId[] = await Assignment.distinct('courseId');
        const courses = await Course.deleteMany({ _id: { $nin: usedCourseIds } });

        const db = mongoose.connection.db!;
        const hasSyllabi = (await db.listCollections({ name: 'syllabi' }).toArray()).length > 0;
        const syllabi = hasSyllabi ? await db.collection('syllabi').countDocuments() : 0;
        if (hasSyllabi) await db.dropCollection('syllabi');

        console.log('Removed:');
        console.log(`  ${connections.deletedCount} connections to removed platforms`);
        console.log(`  ${assignments.deletedCount} assignments from removed platforms and syllabus imports`);
        console.log(`  ${planBlocks.deletedCount} planned study blocks for those assignments`);
        console.log(`  ${courses.deletedCount} courses with no assignments left`);
        console.log(`  ${syllabi} syllabi`);
    } finally {
        await disconnectDatabase();
    }
}

main().catch((err) => {
    console.error('Cleanup failed:', err);
    process.exit(1);
});
