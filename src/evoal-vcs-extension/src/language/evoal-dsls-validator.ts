import { ValidationAcceptor, type ValidationChecks } from 'langium';
import { AttributeDefinition, ClassDefinition, EnumDefinition, Import, Instance, type EvoalDSLsAstType } from './generated/ast.js';
import type { EvoalDSLsServices } from './evoal-dsls-module.js';
import { EvoalWorkspaceManager } from './EvoalWorkspaceManager.js';

/**
 * Register custom validation checks.
 */
export function registerValidationChecks(services: EvoalDSLsServices) {
    const registry  = services.validation.ValidationRegistry;
    const validator = services.validation.EvoalDSLsValidator;

    const checks: ValidationChecks<EvoalDSLsAstType> = {
            ClassDefinition: [
                validator.checkNoCyclicInheritance.bind(validator),
                validator.checkNoDuplicateAttributes.bind(validator),
            ],
            EnumDefinition: [
                validator.checkNoDuplicateEnumLiterals.bind(validator),
            ],
            AttributeDefinition: [
                validator.checkOptionalAttributeConsistency.bind(validator),
            ],
            Import: [
                validator.checkImportExists.bind(validator),
            ],
            Instance: [
                validator.checkNoAbstractInstantiation.bind(validator),
                validator.checkAllRequiredAttributesSet.bind(validator),
            ],
            ProblemInstance: [
                validator.checkNoAbstractInstantiation.bind(validator),
                validator.checkAllRequiredAttributesSet.bind(validator),
            ],
            AlgorithmInstance: [
                validator.checkNoAbstractInstantiation.bind(validator),
                validator.checkAllRequiredAttributesSet.bind(validator),
            ],
            ConstantDefinition: [
            //    validator.checkConstantTypeConsistency.bind(validator),
            ],
        };

    registry.register(checks, validator);
}

/**
 * Implementation of custom validations.
 */
export class EvoalDSLValidator {
    constructor(private readonly services: EvoalDSLsServices) {}

    checkImportExists(
        imp:    Import,
        accept: ValidationAcceptor
    ): void {
        const resolved = (
            this.services.shared.workspace.WorkspaceManager as EvoalWorkspaceManager
        ).resolveImport(imp.language, imp.importedNamespace);

        if (!resolved) {
            accept('error',
                `Cannot resolve import '${imp.importedNamespace}' of language '${imp.language}'.`,
                { node: imp, property: 'importedNamespace' }
            );
        }
    }

    /**
     * Checks if an abstract ClassDefinition is instantiated.
     */
    checkNoAbstractInstantiation(
        instance: Instance,
        accept:   ValidationAcceptor
    ): void {
        const definition = instance.definition?.ref;

        if (definition && definition.abstract) {
            accept('error',
                `Cannot instantiate abstract type '${definition.name}'.`,
                { node: instance, property: 'definition' }
            );
        }
    }

    /**
     * Test for cyclic inheritance of types.
     */
    checkNoCyclicInheritance(
        classDef: ClassDefinition,
        accept:   ValidationAcceptor
    ): void {
        const visited = new Set<ClassDefinition>();
        let current: ClassDefinition | undefined = classDef.superType?.ref as ClassDefinition | undefined;

        while (current) {
            if (visited.has(current)) {
                accept('error',
                    `Cyclic inheritance detected in type '${classDef.name}'.`,
                    { node: classDef, property: 'superType' }
                );
                return;
            }

            if (current === classDef) {
                accept('error',
                    `Type '${classDef.name}' cannot extend itself.`,
                    { node: classDef, property: 'superType' }
                );
                return;
            }

            visited.add(current);
            current = current.superType?.ref as ClassDefinition | undefined;
        }
    }

     /**
      * Check for duplicated attribute names.
      */
    checkNoDuplicateAttributes(
        classDef: ClassDefinition,
        accept:   ValidationAcceptor
    ): void {
        const seen = new Map<string, AttributeDefinition>();

        this.getAllAttributes(classDef.superType?.ref)
            .filter(attr => attr.name)
            .forEach(attr => seen.set(attr.name || "<unknown>", attr))

        // check attributes
        for (const attr of classDef.attributes) {
            if (!attr.name) {
                continue;
            }

            if (seen.has(attr.name)) {
                accept('error',
                    `Duplicate attribute '${attr.name}' — already defined in hierarchy.`,
                    { node: attr, property: 'name' }
                );
            } else {
                seen.set(attr.name, attr);
            }
        }
    }

    /**
     * Check that thre are no duplicated enum literals
     */
    checkNoDuplicateEnumLiterals(
        enumDef: EnumDefinition,
        accept:  ValidationAcceptor
    ): void {
        const seen = new Set<string>();
        for (const literal of enumDef.literals) {
            if (!literal.name) {
                continue;
            }

            if (seen.has(literal.name)) {
                accept('error',
                    `Duplicate enum literal '${literal.name}'.`,
                    { node: literal, property: 'name' }
                );
            }
            seen.add(literal.name);
        }
    }

    /**
     * Check if optional attribute has an initial value. Tihs is not forbidden, but strange.
     */
    checkOptionalAttributeConsistency(
        attr:   AttributeDefinition,
        accept: ValidationAcceptor
    ): void {
        if (attr.optional && attr.initialisation) {
            accept('warning',
                `Attribute '${attr.name}' is optional but has an initialisation — the initialisation will be used if no value is provided.`,
                { node: attr, property: 'optional' }
            );
        }
    }

    /**
     * Check if all required attributes have a value (might also be a default value)
     */
    checkAllRequiredAttributesSet(
        instance: Instance,
        accept:   ValidationAcceptor
    ): void {
        const definition = instance.definition?.ref;
        if (!definition) {
            return;
        }

        // collect all attributes
        const allAttrs = this.getAllAttributes(definition);
        const setAttrs = new Set(
            instance.attributes
                .map(a => a.definition?.ref)
                .filter(attr => attr !== undefined)
        );

        console.log("Checking if all required attributes are set (" + instance.definition.ref?.name + "):")
        allAttrs.forEach(a => console.log("  existing attribute ", a.name))
        setAttrs.forEach(a => console.log("  setting attribute ", a.name))

        allAttrs
            .filter(attr => !attr.optional)
            .filter(attr => attr.initialisation === undefined)
            .filter(attr => !setAttrs.has(attr))
            .forEach(attr => accept('error',
                    `Required attribute '${attr.name}' is not set in instance of '${definition.name}'.`,
                    { node: instance, property: 'attributes' }
            ));
    }

    /**
     * Retrieves all attributes of a ClassDefinition
     */
    private getAllAttributes(classDef: ClassDefinition | undefined): AttributeDefinition[] {
        const result:  AttributeDefinition[] = [];
        const visited = new Set<ClassDefinition>();

        while(classDef !== undefined && !visited.has(classDef)) {
            // mark current class definition as visited
            visited.add(classDef);

            // append attributes
            result.push(...classDef.attributes);
            classDef = classDef.superType?.ref;
        }

        return result;
    }
}


/*
    //TODO type checking for attributes values (instance type safety, integer, string, etc)
    checkAttributeType(attr: Attribute, accept: ValidationAcceptor): void {
        const def = attr.definition?.ref;
        const value = attr.value;
        console.log("SAY SOMETHING")
    
        if (!def || !value || !def.type) return;
    
        const expectedType = def.type;
        const actualType:{ type: string, expression: any } = this.getExpressionType(value);

        if (expectedType.$type != actualType.type) {
            accept('error',
                `Expected ${expectedType.$type} but found ${actualType}`,
                { node: attr, property: 'value' }
            );
        }

        if (expectedType.$type=="DefinitionReference") {
            let exp_instance_type:DefinitionReference = expectedType as DefinitionReference;
            //let act_instance_type:DefinitionReference = actualType.expression as DefinitionReference;
            console.log(exp_instance_type.definition.$nodeDescription?.name);
            //const exp_instance_name:string | undefined = exp_instance_type.definition.$nodeDescription?.name;

            /*if (!this.isTypeOrExtendsType(act_instance_type, exp_instance_name)) {
                accept('error',
                    `Expected instance of ${exp_instance_name} but found ${act_instance_type.definition.$nodeDescription?.name}`,
                    { node: attr, property: 'value' }
                );
            }* / //TODO unbreak this. Need to get instance out.
        }
    }

    isTypeOrExtendsType(actual:Instance, expected_name:string|undefined):boolean {
        //todo climb up supertype searching for match until no supertype
        let matched = false;
        let cur_type: Reference<ClassDefinition> | null = actual.definition;
        let cur_name = cur_type.$nodeDescription?.name
        while (!matched) {
            if (cur_type == null) return false;
            if (cur_name == expected_name) {
                return true;
            }
            cur_type = cur_type.ref?.superType ?? null;
            if (cur_type == null) { //no supertype
                return false;
            }
            cur_name = cur_type.ref?.name;
        }

        return false;
    }

    getExpressionType(expr: any): { type: string, expression: any } {
        console.log("HELP ANYONE TEHRE!s")
        // Literal types
        if (isStringLiteral(expr)) return { type: 'StringType', expression: expr };
        if (isBooleanLiteral(expr)) return { type: 'BooleanType', expression: expr };
        if (isIntegerLiteral(expr)) return { type: 'IntType', expression: expr };
        if (isRealLiteral(expr)) return { type: 'RealType', expression: expr };
        if (isInstance(expr)) {
            console.log(`instance:${expr.definition?.ref?.name}`);
            console.log(`instance:${expr.definition?.ref?.superType?.ref?.name}`);
            return { type: 'InstanceType', expression: expr };
        }
    
        // References
        if (isDataType(expr)) return { type: 'DataType', expression: expr };
        if (isTypeDefinitionReference(expr)) { //TODO no idea if this is right. Before it was "isConstantReference"
            const constant = expr.definition?.ref;
            return constant?.$type
                ? this.getExpressionType(constant.$type)
                : { type: 'unknown', expression: expr };
        }
        if (isSelfReference(expr)) return { type: 'self', expression: expr };
    
        // Value containers
        if (isParantheses(expr)) return this.getExpressionType(expr.subExpression);
        if (isList(expr)) return { type: 'ArrayType', expression: expr };
    
        // Expressions that wrap sub-expressions
        if (isUnaryAddOrSubtractExpression(expr)) return this.getExpressionType(expr.subExpression);
        if (isPowerOfExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isMultiplyDivideModuloExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isAddOrSubtractExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isComparisonExpression(expr)) return this.getExpressionType(expr.leftOperand);
        if (isNotExpression(expr)) return this.getExpressionType(expr.operand);
        if (isAndExpression(expr) || isXorExpression(expr) || isOrExpression(expr)) {
            if (expr.subExpressions.length > 0) {
                return this.getExpressionType(expr.subExpressions[0]);
            }
            return { type: 'unknown', expression: expr };
        }
    
        // Function call
        if (isCall(expr)) return { type: 'unknown', expression: expr };
    
        // Fallback
        return { type: 'unknown', expression: expr };
    }
    
    checkInstanceAttributeDefinitions(instance: Instance, accept: ValidationAcceptor): void {
        console.log("SAY SOMETHING")
        const classDef = instance.definition?.ref;
        if (!classDef) return;
    
        const allowedDefs = new Set<AttributeDefinition>(this.getAllAttributes(classDef));
        const allowedNames = new Set(Array.from(allowedDefs).map(def => def.name));
        //console.log('AllowedDefs for type', typeDef.name, ':', Array.from(allowedDefs).map(d => d.name));
        for (const attr of instance.attributes) {
            const attrDef = attr.definition?.ref;
            if (attrDef && !allowedNames.has(attrDef.name)) {
                accept('error',
                    `Attribute ${attrDef.name} is not defined in type ${classDef.name} or its supertypes.`,
                    { node: attr, property: 'definition' }
                );
            }
        }
    }

    getAllAttributes(typeDef: ClassDefinition): AttributeDefinition[] {
        const result: AttributeDefinition[] = [];
        const visited = new Set<ClassDefinition>();
    
        function collect(current: ClassDefinition | undefined) {
            if (!current || visited.has(current)) return;
            visited.add(current);
            //console.log(current.$type);
    
            if (Array.isArray(current.attributes)) {
                result.push(...current.attributes);
            } else {
                //console.log("attributes are not an array");
                //console.log(current.$type);
            }
    
            collect(current.superType?.ref);
        }
    
        collect(typeDef);
        return result;
    }
*/
